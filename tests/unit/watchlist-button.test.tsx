// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  add: vi.fn<(slug: string, tmdbId: number) => Promise<{ error: string } | undefined>>(),
  remove: vi.fn<(slug: string, movieId: string) => Promise<{ error: string } | undefined>>(),
}));
vi.mock("@/app/(app)/g/[slug]/watchlist/actions", () => ({
  addToWatchlistAction: actions.add,
  removeFromWatchlistAction: actions.remove,
}));
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: toasts }));

import { GroupProvider } from "@/components/layout/group-context";
import { WatchlistButton } from "@/components/movies/watchlist-button";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

function mount(proposedByMe: boolean) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(
      <GroupProvider slug="beta">
        <WatchlistButton variant="icon" tmdbId={7} movieId="m7" proposedByMe={proposedByMe} />
      </GroupProvider>,
    );
  });
  return container.querySelector("button") as HTMLButtonElement;
}

describe("WatchlistButton", () => {
  it("flips at once while the server works and keeps the new state when it succeeds", async () => {
    let finish: (value: undefined) => void = () => undefined;
    actions.add.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const button = mount(false);
    expect(button.getAttribute("aria-label")).toBe("Aggiungi alla mia lista");

    await act(async () => button.click());
    expect(actions.add).toHaveBeenCalledWith("beta", 7);
    expect(button.getAttribute("aria-label")).toBe("Rimuovi dalla mia lista");

    await act(async () => finish(undefined));
    expect(toasts.success).toHaveBeenCalledWith("Aggiunto alla tua lista");
    expect(toasts.error).not.toHaveBeenCalled();
  });

  it("goes back and tells the member why when the server refuses", async () => {
    actions.add.mockResolvedValue({ error: "Il film non è disponibile." });
    const button = mount(false);
    await act(async () => button.click());
    expect(toasts.error).toHaveBeenCalledWith("Il film non è disponibile.");
    expect(button.getAttribute("aria-label")).toBe("Aggiungi alla mia lista");
  });

  it("removes with the movie id and ignores a second tap while it works", async () => {
    let finish: (value: undefined) => void = () => undefined;
    actions.remove.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const button = mount(true);
    await act(async () => button.click());
    await act(async () => button.click());
    expect(actions.remove).toHaveBeenCalledTimes(1);
    expect(actions.remove).toHaveBeenCalledWith("beta", "m7");
    expect(button.getAttribute("aria-label")).toBe("Aggiungi alla mia lista");
    await act(async () => finish(undefined));
    expect(toasts.success).toHaveBeenCalledWith("Rimosso dalla tua lista");
  });
});
