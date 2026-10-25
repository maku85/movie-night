// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { GroupProvider } from "@/components/layout/group-context";
import { GroupSwitcher } from "@/components/layout/group-switcher";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const groups = [
  { slug: "cinema-del-venerdi", groupName: "Cinema del venerdì", role: "ADMIN", members: 4 },
  { slug: "cineforum", groupName: "Cineforum", role: "MEMBER", members: 1 },
  { slug: "cineforum-2", groupName: "Cineforum", role: "ADMIN", members: 6 },
];

function mount(canCreate: boolean) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root?.render(
      <GroupProvider slug="cineforum">
        <GroupSwitcher groupName="Cineforum" canCreate={canCreate} />
      </GroupProvider>,
    ),
  );
  return container;
}

async function open(container: HTMLElement) {
  await act(async () => (container.querySelector("button") as HTMLButtonElement).click());
  await act(async () => undefined);
}

const dialog = () => document.querySelector('[role="dialog"]') as HTMLElement;

describe("GroupSwitcher", () => {
  it("shows the group it is in, with a name that says what it does, and asks for nothing yet", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const button = mount(false).querySelector("button") as HTMLButtonElement;
    expect(button.getAttribute("aria-label")).toBe("Gruppo: Cineforum. Cambia gruppo");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lists the groups when it opens, marks the current one and links each to its own address", async () => {
    const fetchMock = vi.fn(async () => Response.json({ memberships: groups }));
    vi.stubGlobal("fetch", fetchMock);
    await open(mount(false));

    expect(fetchMock).toHaveBeenCalledWith("/api/me");
    const links = [...dialog().querySelectorAll("li a")] as HTMLAnchorElement[];
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/g/cinema-del-venerdi",
      "/g/cineforum",
      "/g/cineforum-2",
    ]);
    // Two groups with the same name stay apart by their role and size.
    expect(links[1].textContent).toContain("Membro");
    expect(links[1].textContent).toContain("1 membro");
    expect(links[2].textContent).toContain("Amministratore");
    expect(links[2].textContent).toContain("6 membri");
    expect(links.map((link) => link.getAttribute("aria-current"))).toEqual([null, "true", null]);
    expect(dialog().textContent).toContain("Tutti i gruppi");
  });

  it("offers to create a group only to who can", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ memberships: groups })),
    );
    await open(mount(false));
    expect(dialog().textContent).not.toContain("Crea un gruppo");
    act(() => root?.unmount());
    document.body.innerHTML = "";

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ memberships: groups })),
    );
    await open(mount(true));
    const create = [...dialog().querySelectorAll("a")].find((a) => a.textContent?.includes("Crea"));
    expect(create?.getAttribute("href")).toBe("/groups/new");
  });

  it("says so when the list cannot be loaded, and tries again on request", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 500 }))
      .mockResolvedValueOnce(Response.json({ memberships: groups }));
    vi.stubGlobal("fetch", fetchMock);
    await open(mount(false));
    expect(dialog().querySelector('[role="alert"]')?.textContent).toContain(
      "Non è stato possibile",
    );

    const retry = [...dialog().querySelectorAll("button")].find((b) => b.textContent === "Riprova");
    await act(async () => retry?.click());
    await act(async () => undefined);
    expect(dialog().querySelectorAll("li a")).toHaveLength(3);
  });
});
