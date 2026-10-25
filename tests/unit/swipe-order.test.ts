import { describe, expect, it } from "vitest";
import { SURPRISE_WINDOW, surprisePage, surpriseStart } from "@/lib/swipe-order";

describe("surpriseStart", () => {
  it("is the same for the same seed and always inside the window", () => {
    for (let n = 0; n < 1000; n++) {
      const seed = `member-${n}:2026-03-01`;
      const start = surpriseStart(seed);
      expect(start).toBe(surpriseStart(seed));
      expect(start).toBeGreaterThanOrEqual(1);
      expect(start).toBeLessThanOrEqual(SURPRISE_WINDOW);
      expect(Number.isInteger(start)).toBe(true);
    }
  });

  it("can start from every page of the window, and members and days differ", () => {
    const starts = new Set<number>();
    for (let n = 0; n < 1000; n++) {
      starts.add(surpriseStart(`member-${n}:2026-03-01`));
    }
    expect([...starts].sort((a, b) => a - b)).toEqual(
      Array.from({ length: SURPRISE_WINDOW }, (_, i) => i + 1),
    );
    const days = new Set(
      Array.from({ length: 60 }, (_, d) => surpriseStart(`same-member:2026-03-${d}`)),
    );
    expect(days.size).toBeGreaterThan(1);
  });

  it("respects a smaller window", () => {
    for (let n = 0; n < 200; n++) {
      expect([1, 2, 3]).toContain(surpriseStart(`seed-${n}`, 3));
    }
  });
});

describe("surprisePage", () => {
  it("reads every page exactly once over `total` steps, whatever the start and the length", () => {
    for (let total = 1; total <= 12; total++) {
      for (let start = 1; start <= SURPRISE_WINDOW; start++) {
        const pages = Array.from({ length: total }, (_, i) => surprisePage(i + 1, start, total));
        expect(
          [...pages].sort((a, b) => a - b),
          `total ${total}, start ${start}`,
        ).toEqual(Array.from({ length: total }, (_, i) => i + 1));
        // It starts at the start page, or at the wrapped one when the catalog is shorter.
        expect(pages[0]).toBe(((start - 1) % total) + 1);
      }
    }
  });

  it("goes on from the start to the last page and then wraps to the first", () => {
    expect(Array.from({ length: 5 }, (_, i) => surprisePage(i + 1, 3, 5))).toEqual([3, 4, 5, 1, 2]);
    expect(Array.from({ length: 5 }, (_, i) => surprisePage(i + 1, 1, 5))).toEqual([1, 2, 3, 4, 5]);
  });
});
