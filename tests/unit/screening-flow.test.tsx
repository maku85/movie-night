// @vitest-environment jsdom
import axe from "axe-core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { GroupProvider } from "@/components/layout/group-context";
import { dateToLocalInput, localDateTimeToDate } from "@/lib/scheduling/local-time";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

import { ScreeningFlow } from "@/components/admin/screening-flow";

const ZONE = "Europe/Rome";
const DAY = 24 * 60 * 60 * 1000;
const inDays = (days: number) => dateToLocalInput(new Date(Date.now() + days * DAY), ZONE);
const isoOf = (local: string) => localDateTimeToDate(local, ZONE).toISOString();

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

function mount(props: Partial<Parameters<typeof ScreeningFlow>[0]> = {}) {
  document.documentElement.lang = "it";
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root?.render(
      <GroupProvider slug="beta">
        <main>
          <h1>Proiezione</h1>
          <h2>Nessuna proiezione attiva</h2>
          <ScreeningFlow
            timeZone={ZONE}
            announced={null}
            defaultDate={null}
            dateRequired={false}
            slotHint="Suggerimento"
            allowDraw
            draw={{}}
            {...props}
          />
        </main>
      </GroupProvider>,
    ),
  );
  return container;
}

const buttonNamed = (name: string) =>
  [...document.querySelectorAll("button")].find((button) => button.textContent === name);

async function click(element: Element | undefined | null) {
  if (!element) throw new Error("element not found");
  await act(async () => {
    (element as HTMLElement).click();
  });
}

function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const dateField = () => document.getElementById("flow-date") as HTMLInputElement | null;

type Call = { url: string; method: string; body?: Record<string, unknown> };

/**
 * A fetch that records every call. The date route answers with `dateStatus`; the search returns
 * one eligible movie; a draw finds nothing.
 */
function stubFetch({ dateStatus = 200 }: { dateStatus?: number } = {}) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({
        url,
        method: init?.method ?? "GET",
        ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}),
      });
      const answer = url.endsWith("/admin/screening-date")
        ? dateStatus === 200
          ? {}
          : { code: "SCREENING_ACTIVE", message: "x" }
        : url.includes("/movies/search")
          ? {
              items: [
                {
                  tmdbId: 7,
                  title: "Film",
                  releaseDate: null,
                  availability: "ELIGIBLE",
                  runtimeMinutes: 90,
                },
              ],
            }
          : { outcome: "SKIPPED", reason: "NO_ELIGIBLE_CANDIDATES" };
      return new Response(JSON.stringify(answer), {
        status: url.endsWith("/admin/screening-date") ? dateStatus : 200,
      });
    }),
  );
  return calls;
}

const dateCalls = (calls: Call[]) => calls.filter((c) => c.url.endsWith("/admin/screening-date"));

async function violations() {
  const result = await axe.run(document.body, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 90))}`);
}

describe("ScreeningFlow", () => {
  it("offers the group's slot and keeps the movie step closed until the date is confirmed", async () => {
    const slot = inDays(3);
    mount({ defaultDate: slot, dateRequired: true });
    expect(dateField()?.value).toBe(slot);
    expect(buttonNamed("Conferma la data")).toBeDefined();
    expect(document.body.textContent).toContain("Conferma prima la data.");
    expect(buttonNamed("Estrai un film")).toBeUndefined();
    expect(await violations()).toEqual([]);
  });

  it("announces the confirmed date, then draws without sending a date of its own", async () => {
    const slot = inDays(3);
    const calls = stubFetch();
    mount({ defaultDate: slot, dateRequired: true });
    await click(buttonNamed("Conferma la data"));
    expect(dateCalls(calls)).toEqual([
      {
        url: "/api/g/beta/admin/screening-date",
        method: "PUT",
        body: { scheduledFor: isoOf(slot) },
      },
    ]);
    expect(dateField()).toBeNull();
    expect(document.body.textContent).toContain("il gruppo la vede nella Home");
    expect(await violations()).toEqual([]);
    await click(buttonNamed("Estrai un film"));
    expect(calls.at(-1)).toMatchObject({ url: "/api/g/beta/admin/selections/draw", body: {} });
  });

  it("keeps the movie step closed when the server refuses the date", async () => {
    stubFetch({ dateStatus: 409 });
    mount({ defaultDate: inDays(3), dateRequired: true });
    await click(buttonNamed("Conferma la data"));
    expect(document.querySelector('[role="alert"]')).not.toBeNull();
    expect(dateField()).not.toBeNull();
    expect(buttonNamed("Estrai un film")).toBeUndefined();
  });

  it("opens on the movie step when a date is already announced, and can change it", async () => {
    const announced = inDays(5);
    const calls = stubFetch();
    mount({ announced: isoOf(announced), defaultDate: announced, dateRequired: true });
    expect(dateField()).toBeNull();
    expect(buttonNamed("Estrai un film")).toBeDefined();
    await click(buttonNamed("Cambia data"));
    expect(dateField()?.value).toBe(announced);
    expect(buttonNamed("Estrai un film")).toBeUndefined();
    const other = inDays(10);
    type(dateField() as HTMLInputElement, other);
    await click(buttonNamed("Conferma la data"));
    expect(dateCalls(calls).map((c) => c.body)).toEqual([{ scheduledFor: isoOf(other) }]);
  });

  it("refuses a date in the past and one too far ahead without asking the server", async () => {
    const calls = stubFetch();
    mount({ defaultDate: inDays(-2), dateRequired: true });
    await click(buttonNamed("Conferma la data"));
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("La data è già passata.");
    type(dateField() as HTMLInputElement, inDays(401));
    await click(buttonNamed("Conferma la data"));
    expect(document.querySelector('[role="alert"]')?.textContent).toMatch(/troppo lontana/);
    expect(calls).toEqual([]);
    expect(buttonNamed("Estrai un film")).toBeUndefined();
  });

  it("needs a date when the group has a usual slot", async () => {
    const calls = stubFetch();
    mount({ defaultDate: inDays(3), dateRequired: true });
    type(dateField() as HTMLInputElement, "");
    expect(buttonNamed("Continua senza data")).toBeUndefined();
    await click(buttonNamed("Conferma la data"));
    expect(document.querySelector('[role="alert"]')?.textContent).toMatch(/giorno fisso/);
    expect(calls).toEqual([]);
  });

  it("without a usual slot goes on with no date, withdrawing any announcement", async () => {
    const calls = stubFetch();
    mount();
    expect(dateField()?.value).toBe("");
    await click(buttonNamed("Continua senza data"));
    expect(dateCalls(calls)).toEqual([
      { url: "/api/g/beta/admin/screening-date", method: "DELETE" },
    ]);
    expect(document.body.textContent).toContain("Data da decidere");
    expect(buttonNamed("Estrai un film")).toBeDefined();
  });

  it("chooses by hand without sending a date of its own", async () => {
    const calls = stubFetch();
    mount({ announced: isoOf(inDays(3)), defaultDate: inDays(3), dateRequired: true });
    await click(document.querySelector('input[value="choose"]'));
    expect(buttonNamed("Estrai un film")).toBeUndefined();
    type(document.getElementById("admin-movie-search") as HTMLInputElement, "Film");
    await click(buttonNamed("Cerca"));
    await click(buttonNamed("Scegli"));
    await click(buttonNamed("Scegli questo film"));
    expect(calls.at(-1)).toEqual({
      url: "/api/g/beta/admin/selections/choose",
      method: "POST",
      body: { tmdbId: 7 },
    });
  });

  it("with the admin-choice method has no draw and no way to pick one", async () => {
    mount({ announced: isoOf(inDays(3)), defaultDate: inDays(3), allowDraw: false });
    expect(document.querySelector('input[name="flow-way"]')).toBeNull();
    expect(buttonNamed("Estrai un film")).toBeUndefined();
    expect(document.getElementById("admin-movie-search")).not.toBeNull();
  });

  it("shows what the draw will follow", async () => {
    mount({ announced: isoOf(inDays(3)), drawNotes: ["Vale il tema «Anni ’80»."] });
    expect(document.body.textContent).toContain("Vale il tema «Anni ’80».");
  });

  it("leaves out who answered «Non ci sono» from the start, and lets the admin put them back", async () => {
    const calls = stubFetch();
    const members = [
      { profileId: "0b4f0a9e-6d2c-4b1e-9a51-3c2d1e0f4a11", displayName: "Anna" },
      { profileId: "1c5e1b8f-7e3d-4c2f-8b62-4d3e2f1a5b22", displayName: "Marco" },
      { profileId: "2d6f2c9a-8f4e-4d3a-9c73-5e4f3a2b6c33", displayName: "Luca" },
    ];
    mount({
      announced: isoOf(inDays(3)),
      draw: {
        members,
        initiallyAbsent: [
          "1c5e1b8f-7e3d-4c2f-8b62-4d3e2f1a5b22",
          "3e7a3d0b-9a5f-4e4b-8d84-6f5a4b3c7d44",
        ],
      },
    });
    const box = (name: string) =>
      [...document.querySelectorAll("label")]
        .find((label) => label.textContent === name)
        ?.querySelector("input") as HTMLInputElement;
    expect(box("Anna").checked).toBe(true);
    expect(box("Marco").checked).toBe(false);
    expect(document.body.textContent).toContain(
      "Già tolti perché hanno risposto «Non ci sono»: Marco.",
    );
    expect(await violations()).toEqual([]);

    await click(buttonNamed("Estrai un film"));
    // Someone no longer in the group is not sent.
    expect(calls.at(-1)?.body).toEqual({ absentIds: ["1c5e1b8f-7e3d-4c2f-8b62-4d3e2f1a5b22"] });

    await click(box("Marco"));
    await click(buttonNamed("Estrai un film"));
    expect(calls.at(-1)?.body).toEqual({});
  });
});
