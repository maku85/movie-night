// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClampedPlot } from "@/components/movies/clamped-plot";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom lays nothing out: report the sizes a browser would, and let a test resize the text.
let sizes = { scrollHeight: 60, clientHeight: 60 };
let resize: () => void = () => {};

beforeEach(() => {
  sizes = { scrollHeight: 60, clientHeight: 60 };
  Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
    configurable: true,
    get: () => sizes.scrollHeight,
  });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", {
    configurable: true,
    get: () => sizes.clientHeight,
  });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

async function mount(props: { text: string; english?: boolean }) {
  const container = document.createElement("div");
  document.body.append(container);
  await act(async () => createRoot(container).render(<ClampedPlot {...props} />));
  return container;
}
const button = (container: HTMLElement) => container.querySelector("button");

describe("ClampedPlot", () => {
  it("has no button when the whole plot fits", async () => {
    const container = await mount({ text: "Breve." });
    expect(button(container)).toBeNull();
  });

  it("offers to read the rest when the plot is cut, and shows all of it on request", async () => {
    sizes = { scrollHeight: 120, clientHeight: 60 };
    const container = await mount({ text: "Una trama molto lunga." });
    const paragraph = container.querySelector("p") as HTMLElement;
    expect(paragraph.className).toContain("line-clamp-3");
    expect(button(container)?.textContent).toBe("Leggi tutto");
    expect(button(container)?.getAttribute("aria-expanded")).toBe("false");

    await act(async () => button(container)?.click());
    expect(paragraph.className).not.toContain("line-clamp");
    expect(button(container)?.textContent).toBe("Mostra meno");
    expect(button(container)?.getAttribute("aria-expanded")).toBe("true");

    await act(async () => button(container)?.click());
    expect(paragraph.className).toContain("line-clamp-3");
  });

  it("measures again when the card changes width", async () => {
    const container = await mount({ text: "Una trama." });
    expect(button(container)).toBeNull();
    sizes = { scrollHeight: 120, clientHeight: 60 };
    await act(async () => resize());
    expect(button(container)).not.toBeNull();
  });

  it("sits above the card's link and marks an English plot", async () => {
    sizes = { scrollHeight: 120, clientHeight: 60 };
    const container = await mount({ text: "A plot.", english: true });
    expect(button(container)?.className).toContain("z-10");
    expect(container.querySelector('[lang="en"]')?.textContent).toBe("A plot.");
    expect(container.textContent).toContain("(in inglese)");
  });
});
