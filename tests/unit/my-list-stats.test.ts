import { describe, expect, it } from "vitest";
import { computeMyListStats } from "@/lib/stats/my-list";

const COMEDY = { id: 35, name: "Commedia" };
const DRAMA = { id: 18, name: "Dramma" };

describe("computeMyListStats", () => {
  it("is all zeros for an empty list", () => {
    expect(computeMyListStats([], 0)).toEqual({
      movies: 0,
      watched: 0,
      totalMinutes: 0,
      withoutRuntime: 0,
      averageMinutes: null,
      genres: [],
    });
  });

  it("adds up runtimes, averages the ones known, and counts a movie in each of its genres", () => {
    const stats = computeMyListStats(
      [
        { runtimeMinutes: 100, genres: [COMEDY, DRAMA] },
        { runtimeMinutes: 91, genres: [DRAMA] },
        { runtimeMinutes: null, genres: [COMEDY] },
        { runtimeMinutes: 0, genres: [DRAMA] },
      ],
      2,
    );
    expect(stats).toMatchObject({
      movies: 4,
      watched: 2,
      totalMinutes: 191,
      withoutRuntime: 2,
      averageMinutes: 96,
    });
    expect(stats.genres).toEqual([
      { id: 18, name: "Dramma", films: 3 },
      { id: 35, name: "Commedia", films: 2 },
    ]);
  });

  it("orders genres with the same count by name", () => {
    const stats = computeMyListStats(
      [
        { runtimeMinutes: 90, genres: [DRAMA] },
        { runtimeMinutes: 90, genres: [COMEDY] },
      ],
      0,
    );
    expect(stats.genres.map((g) => g.name)).toEqual(["Commedia", "Dramma"]);
  });
});
