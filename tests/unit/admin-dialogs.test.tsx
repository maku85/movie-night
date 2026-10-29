// @vitest-environment jsdom
import axe from "axe-core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { GroupProvider } from "@/components/layout/group-context";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: toasts }));

import { AdminAction, AdminCheckbox } from "@/components/admin/admin-controls";
import { MemberDrawControl } from "@/components/admin/member-draw-control";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function mount(element: React.ReactElement) {
  document.documentElement.lang = "it";
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(<GroupProvider slug="beta">{element}</GroupProvider>));
  return container;
}

async function submit(container: HTMLElement) {
  const form = container.querySelector("form") as HTMLFormElement;
  await act(async () => {
    form.requestSubmit();
  });
}

// The dialog is portalled to the body, so axe runs on the whole document, not on the form.
async function violations() {
  const result = await axe.run(document.body, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 90))}`);
}

describe("admin dialogs", () => {
  it("a destructive confirmation has a name, a description and a red confirm button", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const container = mount(
      <main>
        <h1>Pagina</h1>
        <AdminAction
          endpoint="/api/admin/screenings/s1/cancel"
          label="Annulla selezione"
          variant="destructive"
          payload={{ confirm: true, reason: "Motivo di prova" }}
          confirmText="La proiezione sarà annullata e non si può riaprire."
        />
      </main>,
    );
    await submit(container);

    const dialog = document.querySelector('[role="alertdialog"]') as HTMLElement;
    expect(dialog).not.toBeNull();
    const name = document.getElementById(dialog.getAttribute("aria-labelledby") ?? "");
    const description = document.getElementById(dialog.getAttribute("aria-describedby") ?? "");
    expect(name?.textContent).toBe("Annulla selezione?");
    expect(description?.textContent).toContain("non si può riaprire");
    expect(await violations()).toEqual([]);
    // Nothing is sent until the person confirms.
    expect(fetchMock).not.toHaveBeenCalled();
    const confirm = [...dialog.querySelectorAll("button")].find(
      (button) => button.textContent === "Annulla selezione",
    );
    expect(confirm?.className).toMatch(/destructive/);
  });

  it("the invitation link dialog labels the read-only field and copies the link", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ url: "https://example.test/invite/abc" }),
      })),
    );
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const container = mount(
      <main>
        <h1>Pagina</h1>
        <AdminAction endpoint="/api/admin/invitations" label="Crea invito" />
      </main>,
    );
    await submit(container);

    const dialog = document.querySelector('[role="alertdialog"]') as HTMLElement;
    expect(dialog).not.toBeNull();
    const field = dialog.querySelector("input") as HTMLInputElement;
    expect(field.readOnly).toBe(true);
    expect(field.value).toBe("https://example.test/invite/abc");
    expect(await violations()).toEqual([]);

    const copy = [...dialog.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Copia il link"),
    );
    await act(async () => copy?.click());
    expect(writeText).toHaveBeenCalledWith("https://example.test/invite/abc");
    expect(toasts.success).toHaveBeenCalledWith("Link copiato");
  });
});

describe("what an admin form sends", () => {
  function recordBodies() {
    const bodies: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body ?? "{}")));
        return new Response(JSON.stringify({ member: { id: "x", name: "X" }, round: [] }), {
          status: 200,
        });
      }),
    );
    return bodies;
  }

  it("sends the payload as it is now, not as it was when the form mounted", async () => {
    const bodies = recordBodies();
    const id = "1c5e1b8f-7e3d-4c2f-8b62-4d3e2f1a5b22";
    const form = (payload: object) => (
      <AdminAction endpoint="/admin/selections/draw" label="Estrai" payload={payload} />
    );
    const container = mount(form({ absentIds: [id] }));
    await submit(container);
    // The key goes away from the payload: it must not come back from the form's first values.
    act(() => root?.render(<GroupProvider slug="beta">{form({})}</GroupProvider>));
    await submit(container);
    expect(bodies).toEqual([{ absentIds: [id] }, {}]);
  });

  it("starts the fields from `defaultValues`, and what is ticked then is what is sent", async () => {
    const bodies = recordBodies();
    const container = mount(
      <AdminAction
        endpoint="/admin/providers"
        method="PUT"
        label="Salva servizi"
        defaultValues={{ providerIds: ["8"] }}
      >
        <AdminCheckbox name="providerIds" value={8}>
          Netflix
        </AdminCheckbox>
        <AdminCheckbox name="providerIds" value={119}>
          Prime Video
        </AdminCheckbox>
      </AdminAction>,
    );
    const boxes = container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    expect([...boxes].map((box) => box.checked)).toEqual([true, false]);
    await act(async () => boxes[1].click());
    await submit(container);
    expect(bodies).toEqual([{ providerIds: [8, 119] }]);
  });

  it("the member draw sends the members taken out by hand", async () => {
    const bodies = recordBodies();
    const anna = "0b4f0a9e-6d2c-4b1e-9a51-3c2d1e0f4a11";
    const marco = "1c5e1b8f-7e3d-4c2f-8b62-4d3e2f1a5b22";
    const container = mount(
      <MemberDrawControl
        members={[
          { profileId: anna, displayName: "Anna" },
          { profileId: marco, displayName: "Marco" },
        ]}
        announced={false}
      />,
    );
    const marcoBox = [...container.querySelectorAll("label")]
      .find((label) => label.textContent === "Marco")
      ?.querySelector("input") as HTMLInputElement;
    await act(async () => marcoBox.click());
    await submit(container);
    expect(bodies[0]).toEqual({ excludedIds: [marco] });
  });
});
