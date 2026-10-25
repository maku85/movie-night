// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  GenreWheelSpin,
  landingAngle,
  WHEEL_HOLD_MS,
  WHEEL_SPIN_MS,
} from "@/components/admin/genre-wheel-spin";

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

const GENRES = ["Azione", "Commedia", "Fantascienza", "Horror"];

function mount(onFinished: () => void, genres = GENRES, winnerIndex = 2) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(
      <GenreWheelSpin labels={genres} winnerIndex={winnerIndex} onFinished={onFinished} />,
    );
  });
}

const status = () => container.querySelector("[role=status]")?.textContent;
const wheel = () => container.querySelector<HTMLElement>("[style*=rotate]");

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("landingAngle", () => {
  it("puts the middle of the winning sector under the pointer, after whole turns", () => {
    // Four sectors of 90°: the middle of the third (index 2) is at 225°.
    expect((landingAngle(2, 4) + 225) % 360).toBe(0);
    expect(landingAngle(2, 4)).toBeGreaterThan(360);
    // Every sector, any count: the middle of the sector comes back to 0 (top).
    for (const count of [1, 2, 7, 19]) {
      for (let index = 0; index < count; index++) {
        const middle = (index + 0.5) * (360 / count);
        expect(((landingAngle(index, count) + middle) % 360) % 360).toBeCloseTo(0, 6);
      }
    }
  });
});

describe("GenreWheelSpin", () => {
  it("turns for at most 1.5 s, stops on the winning genre, then hands over", () => {
    setReducedMotion(false);
    const finished = vi.fn();
    mount(finished);
    expect(WHEEL_SPIN_MS).toBeLessThanOrEqual(1500);
    expect(status()).toBe("Estrazione del genere in corso");
    expect(wheel()?.style.transform).toBe("rotate(0deg)");

    act(() => vi.advanceTimersByTime(50));
    expect(wheel()?.style.transform).toBe(`rotate(${landingAngle(2, 4)}deg)`);
    expect(wheel()?.style.transition).toContain("transform");

    act(() => vi.advanceTimersByTime(WHEEL_SPIN_MS));
    expect(status()).toBe("Genere estratto: Fantascienza");
    expect(finished).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(WHEEL_HOLD_MS));
    expect(finished).toHaveBeenCalledTimes(1);
  });

  it("shows the result at once, without turning, when motion is reduced", () => {
    setReducedMotion(true);
    const finished = vi.fn();
    mount(finished);
    expect(status()).toBe("Genere estratto: Fantascienza");
    expect(wheel()?.style.transition).toBe("none");

    act(() => vi.advanceTimersByTime(WHEEL_HOLD_MS));
    expect(finished).toHaveBeenCalledTimes(1);
  });

  it("draws one sector per genre, also for a single genre", () => {
    setReducedMotion(true);
    mount(() => undefined);
    expect(container.querySelectorAll("path")).toHaveLength(4);
    act(() => root?.unmount());
    document.body.innerHTML = "";
    mount(() => undefined, ["Dramma"], 0);
    expect(container.querySelectorAll("path")).toHaveLength(0);
    expect(container.querySelectorAll("circle").length).toBeGreaterThan(0);
  });
});
