import { describe, expect, it } from "vitest";
import { filterList, hasListFilters, listFiltersOf } from "@/lib/list-filters";
import type { MovieExtras } from "@/lib/tmdb/types";
import type { MovieRow } from "@/services/movie-service";

function movie(
  id: string,
  overrides: Partial<Omit<MovieRow, "extras">> & { extras?: Partial<MovieExtras> | null } = {},
): { movie: MovieRow } {
  const { extras, ...rest } = overrides;
  return {
    movie: {
      id,
      tmdbId: Number(id),
      title: `Film ${id}`,
      originalTitle: `Film ${id}`,
      overview: "",
      releaseDate: "2014-11-04",
      runtimeMinutes: 100,
      posterPath: null,
      backdropPath: null,
      genres: [{ id: 878, name: "Fantascienza" }],
      extras:
        extras === null
          ? null
          : {
              tagline: null,
              voteAverage: 7.5,
              voteCount: 1000,
              originalLanguage: "en",
              countries: [],
              directors: [],
              writers: [],
              cast: [],
              trailerKey: null,
              fallbackOverview: null,
              ...extras,
            },
      metadataUpdatedAt: new Date(),
      createdAt: new Date(),
      ...rest,
    },
  };
}

const ids = (items: { movie: MovieRow }[]) => items.map((item) => item.movie.id);

describe("filterList", () => {
  const items = [
    movie("1", {}),
    movie("2", {
      genres: [{ id: 35, name: "Commedia" }],
      releaseDate: "1999-03-01",
      runtimeMinutes: 80,
    }),
    movie("3", { runtimeMinutes: null, extras: { originalLanguage: "it", voteAverage: 6.1 } }),
    movie("4", { extras: null }),
    movie("5", { extras: { voteCount: 5, voteAverage: 9.9 } }),
  ];

  it("keeps the list as it is without filters", () => {
    expect(ids(filterList(items, {}))).toEqual(["1", "2", "3", "4", "5"]);
    expect(hasListFilters({})).toBe(false);
  });

  it("filters by genre, year, runtime and language", () => {
    expect(ids(filterList(items, { genre: 35 }))).toEqual(["2"]);
    expect(ids(filterList(items, { year: 1999 }))).toEqual(["2"]);
    expect(ids(filterList(items, { maxRuntime: 90 }))).toEqual(["2"]);
    expect(ids(filterList(items, { language: "it" }))).toEqual(["3"]);
  });

  it("leaves out a movie with no data for a filter in use", () => {
    // 3 has no runtime, 4 has no extras at all.
    expect(ids(filterList(items, { maxRuntime: 200 }))).toEqual(["1", "2", "4", "5"]);
    expect(ids(filterList(items, { language: "en" }))).toEqual(["1", "2", "5"]);
  });

  it("ignores a vote with fewer than 20 voters", () => {
    expect(ids(filterList(items, { minRating: 7 }))).toEqual(["1", "2"]);
    expect(ids(filterList(items, { minRating: 6 }))).toEqual(["1", "2", "3"]);
  });

  it("combines the filters", () => {
    expect(ids(filterList(items, { genre: 878, maxRuntime: 120, minRating: 7 }))).toEqual(["1"]);
  });

  it("sorts by rating (unrated last) or by release, keeping ties in list order", () => {
    expect(ids(filterList(items, { sort: "rating" }))).toEqual(["1", "2", "3", "4", "5"]);
    const more = [
      movie("a", { extras: { voteAverage: 6 } }),
      movie("b", { extras: { voteAverage: 8 } }),
    ];
    expect(ids(filterList(more, { sort: "rating" }))).toEqual(["b", "a"]);
    const dated = [
      movie("old", { releaseDate: "1990-01-01" }),
      movie("new", { releaseDate: "2020-01-01" }),
      movie("none", { releaseDate: null }),
    ];
    expect(ids(filterList(dated, { sort: "newest" }))).toEqual(["new", "old", "none"]);
  });

  it("does not change the list it is given", () => {
    const original = ids(items);
    filterList(items, { sort: "newest" });
    expect(ids(items)).toEqual(original);
  });
});

describe("listFiltersOf", () => {
  it("keeps the filters a list can use and only the orders it has", () => {
    expect(listFiltersOf({ page: 1, genre: 35, q: "dune", sort: "rating" })).toMatchObject({
      genre: 35,
      sort: "rating",
    });
    expect(listFiltersOf({ page: 1, sort: "popular" }).sort).toBeUndefined();
    expect(listFiltersOf({ page: 1, sort: "surprise" }).sort).toBeUndefined();
    expect(hasListFilters(listFiltersOf({ page: 1, genre: 35 }))).toBe(true);
    expect(hasListFilters(listFiltersOf({ page: 1, q: "dune" }))).toBe(false);
  });
});
