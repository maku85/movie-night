import { describe, expect, it } from "vitest";
import { pickWinner } from "@/lib/selection/pool";
import { applyVariety, type VarietyCandidate, varietyNote } from "@/lib/selection/variety";
import { DEFAULT_VARIETY, varietyConfigSchema } from "@/lib/validation/features";

const HORROR = 27;
const COMEDY = 35;
const DRAMA = 18;

const movie = (movieId: string, weight: number, ...genreIds: number[]): VarietyCandidate => ({
  movieId,
  weight,
  genreIds,
});

/** Every ticket once: how many tickets each movie wins is its exact weight. */
function winsByTicket(pool: readonly { movieId: string; weight: number }[]) {
  const total = pool.reduce((sum, c) => sum + c.weight, 0);
  const wins: Record<string, number> = {};
  for (let ticket = 0; ticket < total; ticket++) {
    const { movieId } = pickWinner(pool, () => ticket);
    wins[movieId] = (wins[movieId] ?? 0) + 1;
  }
  return wins;
}

describe("applyVariety", () => {
  it("keeps the weight of a movie that repeats a recent genre and multiplies the others", () => {
    // The plan's example: last evening was a horror, F = 2.
    const result = applyVariety(
      [movie("horror", 2, HORROR), movie("comedy", 2, COMEDY), movie("drama", 1, DRAMA)],
      [HORROR],
      2,
    );
    expect(result.applied).toBe(true);
    expect(result.pool).toEqual([
      { movieId: "horror", weight: 2 },
      { movieId: "comedy", weight: 4 },
      { movieId: "drama", weight: 2 },
    ]);
    expect(winsByTicket(result.pool)).toEqual({ horror: 2, comedy: 4, drama: 2 });
  });

  it.each([2, 3, 4])("uses the factor %i", (factor) => {
    const { pool } = applyVariety([movie("a", 1, HORROR), movie("b", 1, COMEDY)], [HORROR], factor);
    expect(winsByTicket(pool)).toEqual({ a: 1, b: factor });
  });

  it("counts a movie with several genres as repeating when any of them is recent", () => {
    const { pool } = applyVariety(
      [movie("both", 1, COMEDY, HORROR), movie("comedy", 1, COMEDY), movie("drama", 1, DRAMA)],
      [HORROR],
      3,
    );
    expect(pool.map((c) => c.weight)).toEqual([1, 3, 3]);
  });

  it("leaves everything alone when nothing was watched yet", () => {
    const result = applyVariety([movie("a", 2, HORROR), movie("b", 1, COMEDY)], [], 2);
    expect(result.applied).toBe(false);
    expect(result.pool.map((c) => c.weight)).toEqual([2, 1]);
  });

  it("leaves the weights alone when every candidate repeats a recent genre", () => {
    const result = applyVariety(
      [movie("a", 2, HORROR), movie("b", 1, HORROR, COMEDY), movie("c", 1, COMEDY, DRAMA)],
      [HORROR, COMEDY],
      4,
    );
    // Horror and comedy are both in at least two of three, so both are common: nothing counts.
    expect(result.relevantGenreIds).toEqual([]);
    expect(result.applied).toBe(false);
    expect(result.pool.map((c) => c.weight)).toEqual([2, 1, 1]);
  });

  it("leaves the weights alone when no candidate has a recent genre", () => {
    const result = applyVariety([movie("a", 1, COMEDY), movie("b", 1, DRAMA)], [HORROR], 3);
    expect(result.applied).toBe(false);
    expect(result.pool.map((c) => c.weight)).toEqual([1, 1]);
  });

  describe("a genre in too many candidates", () => {
    it("exactly half of the pool is not too many", () => {
      const result = applyVariety(
        [movie("a", 1, HORROR), movie("b", 1, HORROR), movie("c", 1, COMEDY), movie("d", 1, DRAMA)],
        [HORROR],
        2,
      );
      expect(result.ignoredGenreIds).toEqual([]);
      expect(result.pool.map((c) => c.weight)).toEqual([1, 1, 2, 2]);
    });

    it("more than half is ignored, and so is the penalty", () => {
      const result = applyVariety(
        [
          movie("a", 1, HORROR),
          movie("b", 1, HORROR),
          movie("c", 1, HORROR),
          movie("d", 1, COMEDY),
        ],
        [HORROR],
        2,
      );
      expect(result.ignoredGenreIds).toEqual([HORROR]);
      expect(result.relevantGenreIds).toEqual([]);
      expect(result.applied).toBe(false);
      expect(result.pool.map((c) => c.weight)).toEqual([1, 1, 1, 1]);
    });

    it("one common recent genre does not hide another that still counts", () => {
      const result = applyVariety(
        [
          movie("a", 1, DRAMA, HORROR),
          movie("b", 1, DRAMA),
          movie("c", 1, DRAMA),
          movie("d", 1, COMEDY),
        ],
        [DRAMA, HORROR],
        2,
      );
      expect(result.ignoredGenreIds).toEqual([DRAMA]);
      expect(result.relevantGenreIds).toEqual([HORROR]);
      expect(result.pool.map((c) => c.weight)).toEqual([1, 2, 2, 2]);
    });

    it("a single candidate: its genres are in all of the pool, so they are ignored", () => {
      const result = applyVariety([movie("only", 1, HORROR)], [HORROR], 2);
      expect(result.applied).toBe(false);
      expect(result.pool).toEqual([{ movieId: "only", weight: 1 }]);
    });
  });

  it("keeps the order and the base weights it was given", () => {
    const result = applyVariety([movie("b", 3, COMEDY), movie("a", 2, HORROR)], [HORROR], 2);
    expect(result.pool).toEqual([
      { movieId: "b", weight: 6 },
      { movieId: "a", weight: 2 },
    ]);
  });

  it("does not repeat a genre listed twice in the recent evenings", () => {
    const once = applyVariety([movie("a", 1, HORROR), movie("b", 1, COMEDY)], [HORROR], 2);
    const twice = applyVariety([movie("a", 1, HORROR), movie("b", 1, COMEDY)], [HORROR, HORROR], 2);
    expect(twice).toEqual(once);
  });

  it.each([0, 1.5, -2, Number.NaN])("refuses the factor %s", (factor) => {
    expect(() => applyVariety([movie("a", 1, HORROR)], [HORROR], factor)).toThrow(RangeError);
  });
});

describe("varietyConfigSchema", () => {
  it("fills the defaults and keeps what it is given", () => {
    expect(varietyConfigSchema.parse({})).toEqual(DEFAULT_VARIETY);
    expect(varietyConfigSchema.parse({ recentCount: 5, factor: 4 })).toEqual({
      recentCount: 5,
      factor: 4,
    });
  });

  it.each([
    { recentCount: 0 },
    { recentCount: 6 },
    { recentCount: 1.5 },
    { factor: 1 },
    { factor: 5 },
    { factor: 2.5 },
    { other: true },
  ])("refuses %j", (config) => {
    expect(varietyConfigSchema.safeParse(config).success).toBe(false);
  });
});

describe("varietyNote", () => {
  const variety = {
    applied: true,
    recentGenres: ["Horror", "Thriller"],
    weights: [
      { movieId: "a", base: 2, final: 2 },
      { movieId: "b", base: 2, final: 4 },
    ],
  };

  it("explains a movie that was made more likely", () => {
    expect(varietyNote(variety, "b")).toBe(
      "Anti-ripetizione: non ripeteva i generi recenti (Horror, Thriller), peso 4 invece di 2.",
    );
  });

  it("explains a movie that kept its weight", () => {
    expect(varietyNote(variety, "a")).toBe(
      "Anti-ripetizione: ha un genere delle ultime serate (Horror, Thriller), peso 2.",
    );
  });

  it("says nothing when the rule changed nothing or the movie is unknown", () => {
    expect(varietyNote({ ...variety, applied: false }, "b")).toBeNull();
    expect(varietyNote(variety, "zzz")).toBeNull();
  });
});
