// The "A sorpresa" order of the deck: the catalog ranked by rating, but read from another page each
// day, so members do not all swipe the same first films. Pure and integer-only, so it is tested by
// listing every case.

/** The deck starts within this many pages of the best rated (a page is about 40 movies). */
export const SURPRISE_WINDOW = 10;

/** Where a surprise deck started and how many pages the catalog had then; both stay fixed while it is read. */
export type SurpriseOrder = { start: number; total: number };

/** The page, from 1 to `window`, a member starts from: the same for the same seed (member and day). */
export function surpriseStart(seed: string, window = SURPRISE_WINDOW): number {
  // FNV-1a over the code points: a stable spread, no randomness to fake in tests.
  let hash = 0x811c9dc5;
  for (const char of seed) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return (hash % window) + 1;
}

/**
 * The catalog page read at a step of the deck (1, 2, 3...). It goes on from `start` to the last page
 * and then wraps to page 1, so over `total` steps every page comes up once.
 */
export function surprisePage(step: number, start: number, total: number): number {
  return ((start - 1 + step - 1) % total) + 1;
}
