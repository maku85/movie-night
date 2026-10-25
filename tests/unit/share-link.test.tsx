// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { ShareButton, WhatsAppLink } from "@/components/forms/share-button";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

function mount(element: React.ReactElement) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(element));
  return container;
}

// The message is about one group's evening: the link must open that group for whoever reads it,
// not the group they happened to use last.
describe("sharing an evening", () => {
  it("the WhatsApp message carries the address of the group's page", () => {
    const link = mount(
      <WhatsAppLink text="Venerdì guardiamo «Dune»" path="/g/cineforum" />,
    ).querySelector("a");
    const href = decodeURIComponent(link?.getAttribute("href") ?? "");
    expect(href).toContain(`${window.location.origin}/g/cineforum`);
  });

  it("without a path it is the bare address of the app, as before", () => {
    const link = mount(<WhatsAppLink text="x" />).querySelector("a");
    const href = decodeURIComponent(link?.getAttribute("href") ?? "");
    expect(href.endsWith(window.location.origin)).toBe(true);
  });

  it("the share sheet gets the same address", async () => {
    const share = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { ...navigator, share });
    const button = mount(<ShareButton text="Venerdì" path="/g/cineforum" />).querySelector(
      "button",
    );
    await act(async () => button?.click());
    expect(share).toHaveBeenCalledWith({
      text: "Venerdì",
      url: `${window.location.origin}/g/cineforum`,
    });
  });
});
