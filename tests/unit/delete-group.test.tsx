// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, refresh: vi.fn() }),
}));
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: toasts }));

import { DeleteGroup, lossSentence } from "@/components/admin/delete-group";
import { GroupProvider } from "@/components/layout/group-context";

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

const summary = {
  name: "Cinema del venerdì",
  members: 4,
  screenings: 12,
  ratings: 38,
  proposals: 1,
};

function mount() {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root?.render(
      <GroupProvider slug="cinema-del-venerdi">
        <DeleteGroup summary={summary} />
      </GroupProvider>,
    ),
  );
  return container;
}

const dialog = () => document.querySelector('[role="alertdialog"]') as HTMLElement;
const confirm = () =>
  [...dialog().querySelectorAll("button")].find((b) => b.type === "submit") as HTMLButtonElement;

async function type(value: string) {
  const input = dialog().querySelector("#confirm-name") as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function open(container: HTMLElement) {
  await act(async () => (container.querySelector("button") as HTMLButtonElement).click());
}

describe("lossSentence", () => {
  it("counts what goes, in the singular and the plural", () => {
    expect(lossSentence(summary)).toBe("4 membri, 12 serate, 38 voti e 1 proposta");
    expect(lossSentence({ ...summary, members: 1, screenings: 1, ratings: 0, proposals: 0 })).toBe(
      "1 membro, 1 serata, 0 voti e 0 proposte",
    );
  });
});

describe("DeleteGroup", () => {
  it("says what is lost and that it cannot be undone, and starts with the button off", async () => {
    await open(mount());
    expect(dialog().textContent).toContain("Cancellare «Cinema del venerdì»?");
    expect(dialog().textContent).toContain("4 membri, 12 serate, 38 voti e 1 proposta");
    expect(dialog().textContent).toContain("Non si può annullare");
    expect(dialog().querySelector("label[for='confirm-name']")?.textContent).toContain(
      "scrivi il nome",
    );
    expect(confirm().disabled).toBe(true);
  });

  it("turns on only when the typed text is the name, ignoring spaces around it", async () => {
    await open(mount());
    await type("Cinema del venerdi");
    expect(confirm().disabled).toBe(true);
    await type("cinema del venerdì");
    expect(confirm().disabled).toBe(true);
    await type("  Cinema del venerdì ");
    expect(confirm().disabled).toBe(false);
  });

  it("deletes through the API of this group, then leaves for `/`", async () => {
    const fetchMock = vi.fn(async () => Response.json({ deleted: true }));
    vi.stubGlobal("fetch", fetchMock);
    await open(mount());
    await type("Cinema del venerdì");
    await act(async () => confirm().click());
    await act(async () => undefined);

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/g/cinema-del-venerdi",
      expect.objectContaining({
        method: "DELETE",
        body: JSON.stringify({ confirmName: "Cinema del venerdì" }),
      }),
    );
    expect(toasts.success).toHaveBeenCalledWith("Gruppo cancellato");
    expect(nav.replace).toHaveBeenCalledWith("/");
  });

  it("stays open and shows the refusal when the server says no", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ code: "FORBIDDEN" }, { status: 403 })),
    );
    await open(mount());
    await type("Cinema del venerdì");
    await act(async () => confirm().click());
    await act(async () => undefined);

    expect(dialog().querySelector('[role="alert"]')?.textContent).toContain("permessi");
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("forgets what was typed when it is closed", async () => {
    const container = mount();
    await open(container);
    await type("Cinema");
    const cancel = [...dialog().querySelectorAll("button")].find(
      (b) => b.textContent === "Indietro",
    );
    await act(async () => cancel?.click());
    await open(container);
    expect((dialog().querySelector("#confirm-name") as HTMLInputElement).value).toBe("");
  });
});
