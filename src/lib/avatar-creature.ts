/** A creature is a short seed; the same seed always draws the same creature. */
export const CREATURE_SEED_PATTERN = /^[0-9a-z]{6,12}$/;

const SEED_LENGTH = 8;

/** A new random seed. Only the browser calls it: the server accepts any well-formed seed. */
export function randomCreatureSeed(): string {
  let seed = "";
  while (seed.length < SEED_LENGTH) {
    seed += Math.floor(Math.random() * 36).toString(36);
  }
  return seed;
}

/** FNV-1a: spreads a seed over 32 bits. */
function hash(seed: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < seed.length; index++) {
    value ^= seed.charCodeAt(index);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
}

/** mulberry32: a small deterministic generator. */
function generator(seed: string): () => number {
  let state = hash(seed);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const BODIES = [
  { kind: "circle", width: 36, height: 36 },
  { kind: "ellipse", width: 40, height: 32 },
  { kind: "rect", width: 36, height: 34 },
  { kind: "ellipse", width: 32, height: 40 },
] as const;

export const EAR_STYLES = ["none", "cat", "bear", "bunny", "horns", "antenna"] as const;
export const EYE_COUNTS = [1, 2, 3] as const;
export const MOUTHS = ["smile", "open", "flat", "cat", "teeth"] as const;

export type CreatureTraits = {
  body: (typeof BODIES)[number];
  ears: (typeof EAR_STYLES)[number];
  eyes: (typeof EYE_COUNTS)[number];
  /** Eyes without a pupil. */
  plainEyes: boolean;
  mouth: (typeof MOUTHS)[number];
  cheeks: boolean;
};

/** What a seed looks like, as plain choices: the component only draws them. */
export function creatureTraits(seed: string): CreatureTraits {
  const next = generator(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)];
  return {
    body: pick(BODIES),
    ears: pick(EAR_STYLES),
    eyes: pick(EYE_COUNTS),
    plainEyes: next() < 0.3,
    mouth: pick(MOUTHS),
    cheeks: next() < 0.5,
  };
}
