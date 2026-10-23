// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { DrawReel, HOLD_MS, SPIN_MS } from "@/components/admin/draw-reel";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

let root: Root | undefined;
let container: HTMLElement;

function setReducedMotion(reduce: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: reduce && query.includes("reduce"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}

function mount(onFinished: () => void) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(
      <DrawReel
        decoys={["/a.jpg", "/b.jpg"]}
        winner={{ title: "Dune", posterPath: "/dune.jpg" }}
        onFinished={onFinished}
      />,
    );
  });
}

const status = () => container.querySelector("[role=status]")?.textContent;
const strip = () => container.querySelector<HTMLElement>("[style*=translateX]");

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("DrawReel", () => {
  it("scrolls for at most 1.5 s, lands on the winner, then hands over", () => {
    setReducedMotion(false);
    const finished = vi.fn();
    mount(finished);
    expect(SPIN_MS).toBeLessThanOrEqual(1500);
    expect(status()).toBe("Estrazione in corso");
    const start = strip()?.style.transform;

    act(() => vi.advanceTimersByTime(50));
    expect(strip()?.style.transform).not.toBe(start);
    expect(strip()?.style.transition).toContain("transform");

    act(() => vi.advanceTimersByTime(SPIN_MS));
    expect(status()).toBe("Estratto: Dune");
    expect(finished).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(HOLD_MS));
    expect(finished).toHaveBeenCalledTimes(1);
  });

  it("shows the winner at once, without moving, when motion is reduced", () => {
    setReducedMotion(true);
    const finished = vi.fn();
    mount(finished);
    expect(status()).toBe("Estratto: Dune");
    expect(strip()?.style.transition).toBe("none");

    act(() => vi.advanceTimersByTime(HOLD_MS));
    expect(finished).toHaveBeenCalledTimes(1);
  });

  it("puts the winner in the last slot whatever the decoys are", () => {
    setReducedMotion(true);
    mount(() => undefined);
    const posters = [...container.querySelectorAll("img")];
    expect(posters.at(-1)?.getAttribute("src")).toContain("/dune.jpg");
    expect(posters.slice(0, -1).some((img) => img.getAttribute("src")?.includes("/dune.jpg"))).toBe(
      false,
    );
  });
});
