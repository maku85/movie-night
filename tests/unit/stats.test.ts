import { describe, expect, it } from "vitest";
import { computeStats, type StatsScreening } from "@/lib/stats/compute";

const drama = { id: 18, name: "Dramma" };
const horror = { id: 27, name: "Horror" };
const anna = { profileId: "p-anna", displayName: "Anna" };
const marco = { profileId: "p-marco", displayName: "Marco" };
const netflix = { id: 8, name: "Netflix" };
const prime = { id: 119, name: "Prime Video" };

function screening(overrides: Partial<StatsScreening> = {}): StatsScreening {
  return {
    runtimeMinutes: 100,
    genres: [drama],
    proposers: [anna],
    providers: [netflix],
    ratingAverage: null,
    ...overrides,
  };
}

describe("computeStats", () => {
  it("is empty and does not divide by zero with no screenings", () => {
    expect(computeStats([], null)).toEqual({
      screenings: 0,
      totalMinutes: 0,
      withoutRuntime: 0,
      genres: [],
      providers: [],
      unknownPlatform: 0,
      luckyProposers: [],
      topAttendees: null,
    });
  });

  it("adds up the runtime and reports the films without one instead of counting them as zero", () => {
    const stats = computeStats(
      [
        screening({ runtimeMinutes: 120 }),
        screening({ runtimeMinutes: null }),
        screening({ runtimeMinutes: 0 }),
        screening({ runtimeMinutes: 90 }),
      ],
      null,
    );
    expect(stats.totalMinutes).toBe(210);
    expect(stats.withoutRuntime).toBe(2);
    expect(stats.screenings).toBe(4);
  });

  it("counts a film in every one of its genres, most watched first, ties by name", () => {
    const stats = computeStats(
      [
        screening({ genres: [drama, horror] }),
        screening({ genres: [horror] }),
        screening({ genres: [drama] }),
        screening({ genres: [horror] }),
      ],
      null,
    );
    expect(stats.genres.map((g) => [g.name, g.films])).toEqual([
      ["Horror", 3],
      ["Dramma", 2],
    ]);
    const tie = computeStats(
      [screening({ genres: [horror] }), screening({ genres: [drama] })],
      null,
    );
    expect(tie.genres.map((g) => g.name)).toEqual(["Dramma", "Horror"]);
  });

  it("averages the votes per genre over the films that have one", () => {
    const stats = computeStats(
      [
        screening({ genres: [drama], ratingAverage: 4 }),
        screening({ genres: [drama], ratingAverage: 3 }),
        screening({ genres: [drama], ratingAverage: null }),
        screening({ genres: [horror], ratingAverage: null }),
      ],
      null,
    );
    expect(stats.genres.find((g) => g.id === 18)?.averageScore).toBe(3.5);
    expect(stats.genres.find((g) => g.id === 27)?.averageScore).toBeNull();
  });

  it("counts platforms, and a screening with none recorded as unknown", () => {
    const stats = computeStats(
      [
        screening({ providers: [netflix, prime] }),
        screening({ providers: [netflix] }),
        screening({ providers: [] }),
        screening({ providers: null }),
      ],
      null,
    );
    expect(stats.providers.map((p) => [p.name, p.count])).toEqual([
      ["Netflix", 2],
      ["Prime Video", 1],
    ]);
    expect(stats.unknownPlatform).toBe(2);
  });

  it("ranks the winning proposers by profile, with the latest name they had", () => {
    const stats = computeStats(
      [
        screening({ proposers: [{ profileId: "p-anna", displayName: "Anna R." }, marco] }),
        screening({ proposers: [anna] }),
        screening({ proposers: [] }),
      ],
      null,
    );
    expect(stats.luckyProposers.map((p) => [p.name, p.count])).toEqual([
      ["Anna", 2],
      ["Marco", 1],
    ]);
  });

  it("ranks attendance only when it is tracked, and an empty list is not null", () => {
    expect(computeStats([screening()], null).topAttendees).toBeNull();
    expect(computeStats([screening()], []).topAttendees).toEqual([]);
    const stats = computeStats([screening(), screening()], [anna, marco, anna]);
    expect(stats.topAttendees?.map((p) => [p.name, p.count])).toEqual([
      ["Anna", 2],
      ["Marco", 1],
    ]);
  });
});
