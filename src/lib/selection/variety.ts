import type { Candidate } from "./pool";

export type VarietyCandidate = Candidate & { genreIds: readonly number[] };

export type VarietyResult = {
  /** The candidates with their final weights, in the same order. */
  pool: Candidate[];
  /** Genres of the recent evenings that count (those that are not too common in the pool). */
  relevantGenreIds: number[];
  /** Recent genres left out because more than half of the candidates have them. */
  ignoredGenreIds: number[];
  /** Whether any weight changed. */
  applied: boolean;
};

/**
 * Anti-repetition. A candidate sharing a genre with the recent evenings keeps its weight, the
 * others are multiplied by `factor` (an integer). A genre present in more than half of the
 * candidates does not count: it would not tell the movies apart. When the rule cannot tell them
 * apart (nothing recent counts, or every candidate or none repeats), the weights stay as they are.
 */
export function applyVariety(
  pool: readonly VarietyCandidate[],
  recentGenreIds: readonly number[],
  factor: number,
): VarietyResult {
  if (!Number.isInteger(factor) || factor < 1) {
    throw new RangeError(`The factor must be a positive integer, got ${factor}`);
  }
  const recent = [...new Set(recentGenreIds)].sort((a, b) => a - b);
  const common = (genreId: number) =>
    pool.filter((candidate) => candidate.genreIds.includes(genreId)).length * 2 > pool.length;
  const ignoredGenreIds = recent.filter(common);
  const relevantGenreIds = recent.filter((genreId) => !ignoredGenreIds.includes(genreId));

  const repeats = pool.map((candidate) =>
    candidate.genreIds.some((genreId) => relevantGenreIds.includes(genreId)),
  );
  const applied = repeats.some(Boolean) && !repeats.every(Boolean);
  return {
    pool: pool.map((candidate, index) => ({
      movieId: candidate.movieId,
      weight: applied && !repeats[index] ? candidate.weight * factor : candidate.weight,
    })),
    relevantGenreIds,
    ignoredGenreIds,
    applied,
  };
}

export type VarietyNoteInput = {
  applied: boolean;
  recentGenres: readonly string[];
  weights: readonly { movieId: string; base: number; final: number }[];
};

/**
 * Why the drawn movie was more or less likely, for the history; null when the rule changed
 * nothing. Italian, like the other labels in this folder.
 */
export function varietyNote(variety: VarietyNoteInput, movieId: string): string | null {
  const entry = variety.weights.find((weight) => weight.movieId === movieId);
  if (!variety.applied || !entry) {
    return null;
  }
  const recent = variety.recentGenres.join(", ");
  return entry.final > entry.base
    ? `Anti-ripetizione: non ripeteva i generi recenti (${recent}), peso ${entry.final} invece di ${entry.base}.`
    : `Anti-ripetizione: ha un genere delle ultime serate (${recent}), peso ${entry.final}.`;
}
