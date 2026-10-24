import type { RandomInt } from "./random";

export type SelectionMethod = "WEIGHTED" | "UNIFORM";

/** One movie that may be drawn, and the people who proposed it. */
export type PoolInput = {
  movieId: string;
  proposerIds: readonly string[];
  eligible: boolean;
};

export type Candidate = { movieId: string; weight: number };

/**
 * The movies a draw can pick from. WEIGHTED: the weight is the number of distinct proposers.
 * UNIFORM: every movie weighs 1. Ineligible movies and movies nobody proposes are left out.
 * The order is fixed (by movie id) so the same random number always picks the same movie.
 */
export function buildCandidatePool(
  inputs: readonly PoolInput[],
  method: SelectionMethod,
): Candidate[] {
  return inputs
    .filter((input) => input.eligible)
    .map((input) => ({
      movieId: input.movieId,
      proposers: new Set(input.proposerIds).size,
    }))
    .filter((input) => input.proposers > 0)
    .map(({ movieId, proposers }) => ({ movieId, weight: method === "WEIGHTED" ? proposers : 1 }))
    .sort((a, b) => (a.movieId < b.movieId ? -1 : a.movieId > b.movieId ? 1 : 0));
}

export function totalWeight(pool: readonly Candidate[]): number {
  return pool.reduce((sum, candidate) => sum + candidate.weight, 0);
}

/**
 * Picks one movie with probability weight / total, using integer arithmetic only: one random
 * integer below the total weight, then a walk over the cumulative weights.
 */
export function pickWinner<T extends Candidate>(pool: readonly T[], randomInt: RandomInt): T {
  const total = totalWeight(pool);
  if (pool.length === 0 || total <= 0) {
    throw new RangeError("Cannot draw from an empty pool");
  }
  const ticket = randomInt(total);
  if (!Number.isInteger(ticket) || ticket < 0 || ticket >= total) {
    throw new RangeError(`Random source returned ${ticket}, expected an integer below ${total}`);
  }
  let upTo = 0;
  for (const candidate of pool) {
    upTo += candidate.weight;
    if (ticket < upTo) {
      return candidate;
    }
  }
  throw new Error("unreachable: the ticket is below the total weight");
}

export const pickWeighted = pickWinner;

/** Every movie weighs 1, whatever the pool says. */
export function pickUniform(pool: readonly Candidate[], randomInt: RandomInt): Candidate {
  return pickWinner(
    pool.map((candidate) => ({ ...candidate, weight: 1 })),
    randomInt,
  );
}

/** Exact odds as fractions of integers, for display and tests. */
export function odds(
  pool: readonly Candidate[],
): { movieId: string; weight: number; total: number }[] {
  const total = totalWeight(pool);
  return pool.map((candidate) => ({ movieId: candidate.movieId, weight: candidate.weight, total }));
}
