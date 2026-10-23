import { describe, expect, it, vi } from "vitest";
import {
  buildCandidatePool,
  odds,
  type PoolInput,
  pickUniform,
  pickWeighted,
  totalWeight,
} from "@/lib/selection/pool";
import { secureRandomInt } from "@/lib/selection/random";

const input = (movieId: string, proposers: number, eligible = true): PoolInput => ({
  movieId,
  proposerIds: Array.from({ length: proposers }, (_, i) => `p${i}`),
  eligible,
});

// The example from SPEC §8.1: 4, 3, 2 and 1 proposers.
const example = [
  input("a-interstellar", 4),
  input("b-inception", 3),
  input("c-dune", 2),
  input("d-arrival", 1),
];

describe("buildCandidatePool", () => {
  it("weights each movie by its number of distinct proposers", () => {
    expect(buildCandidatePool(example, "WEIGHTED")).toEqual([
      { movieId: "a-interstellar", weight: 4 },
      { movieId: "b-inception", weight: 3 },
      { movieId: "c-dune", weight: 2 },
      { movieId: "d-arrival", weight: 1 },
    ]);
  });

  it("counts a proposer once, however many times they appear", () => {
    const duplicated: PoolInput = {
      movieId: "m",
      proposerIds: ["p1", "p1", "p1", "p2"],
      eligible: true,
    };
    expect(buildCandidatePool([duplicated], "WEIGHTED")).toEqual([{ movieId: "m", weight: 2 }]);
  });

  it("gives every movie weight 1 when uniform, whatever the proposers", () => {
    expect(buildCandidatePool(example, "UNIFORM").map((c) => c.weight)).toEqual([1, 1, 1, 1]);
  });

  it("leaves out ineligible movies and movies nobody proposes", () => {
    const pool = buildCandidatePool(
      [input("ok", 2), input("unavailable", 5, false), input("nobody", 0)],
      "WEIGHTED",
    );
    expect(pool).toEqual([{ movieId: "ok", weight: 2 }]);
  });

  it("returns the same order whatever the order of the input", () => {
    const forward = buildCandidatePool(example, "WEIGHTED");
    const backward = buildCandidatePool([...example].reverse(), "WEIGHTED");
    expect(backward).toEqual(forward);
  });

  it("is empty when nothing can be drawn", () => {
    expect(buildCandidatePool([], "WEIGHTED")).toEqual([]);
    expect(buildCandidatePool([input("x", 3, false)], "UNIFORM")).toEqual([]);
  });
});

describe("pickWeighted", () => {
  const pool = buildCandidatePool(example, "WEIGHTED");

  it("maps every possible ticket to the movie that owns it", () => {
    const winners = Array.from(
      { length: totalWeight(pool) },
      (_, ticket) => pickWeighted(pool, () => ticket).movieId,
    );
    expect(winners).toEqual([
      "a-interstellar",
      "a-interstellar",
      "a-interstellar",
      "a-interstellar",
      "b-inception",
      "b-inception",
      "b-inception",
      "c-dune",
      "c-dune",
      "d-arrival",
    ]);
  });

  it("therefore wins with exactly the odds 40%, 30%, 20% and 10%", () => {
    const wins = new Map<string, number>();
    for (let ticket = 0; ticket < 10; ticket++) {
      const { movieId } = pickWeighted(pool, () => ticket);
      wins.set(movieId, (wins.get(movieId) ?? 0) + 1);
    }
    expect([...wins.values()]).toEqual([4, 3, 2, 1]);
  });

  it("asks the random source once, for an integer below the total weight", () => {
    const random = vi.fn(() => 0);
    pickWeighted(pool, random);
    expect(random).toHaveBeenCalledTimes(1);
    expect(random).toHaveBeenCalledWith(10);
  });

  it("works with a single candidate", () => {
    expect(pickWeighted([{ movieId: "only", weight: 3 }], () => 2).movieId).toBe("only");
  });

  it("refuses an empty pool", () => {
    expect(() => pickWeighted([], () => 0)).toThrow(RangeError);
  });

  it("refuses a random source that answers outside the range", () => {
    for (const bad of [10, -1, 1.5, Number.NaN]) {
      expect(() => pickWeighted(pool, () => bad)).toThrow(RangeError);
    }
  });
});

describe("pickUniform", () => {
  it("ignores the weights: each movie owns exactly one ticket", () => {
    const heavy = [
      { movieId: "a", weight: 9 },
      { movieId: "b", weight: 1 },
    ];
    const random = vi.fn((_max: number) => 0);
    random.mockReturnValueOnce(0).mockReturnValueOnce(1);
    expect(pickUniform(heavy, random).movieId).toBe("a");
    expect(pickUniform(heavy, random).movieId).toBe("b");
    expect(random).toHaveBeenNthCalledWith(1, 2);
    expect(random).toHaveBeenNthCalledWith(2, 2);
  });
});

describe("odds", () => {
  it("expresses the chances as integer fractions", () => {
    expect(odds(buildCandidatePool(example, "WEIGHTED"))).toEqual([
      { movieId: "a-interstellar", weight: 4, total: 10 },
      { movieId: "b-inception", weight: 3, total: 10 },
      { movieId: "c-dune", weight: 2, total: 10 },
      { movieId: "d-arrival", weight: 1, total: 10 },
    ]);
  });
});

describe("secureRandomInt", () => {
  it("stays inside [0, max)", () => {
    for (let i = 0; i < 2000; i++) {
      const value = secureRandomInt(7);
      expect(Number.isInteger(value) && value >= 0 && value < 7).toBe(true);
    }
    expect(secureRandomInt(1)).toBe(0);
  });
});
