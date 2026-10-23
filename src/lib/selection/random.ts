import { randomInt } from "node:crypto";

/** A uniformly random integer in [0, maxExclusive). Injected so tests can be deterministic. */
export type RandomInt = (maxExclusive: number) => number;

/** Cryptographically secure; this is what production uses. */
export const secureRandomInt: RandomInt = (maxExclusive) => randomInt(maxExclusive);
