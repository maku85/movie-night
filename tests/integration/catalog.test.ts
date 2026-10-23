import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { groupProviders, groupSettings, movies } from "@/lib/db/schema";
import { TmdbError } from "@/lib/tmdb/types";
import { browseCatalog, getMovieDetail } from "@/services/catalog-service";
import {
  ensureMovieDetails,
  METADATA_TTL_MS,
  upsertMovieSummaries,
} from "@/services/movie-service";
import { createFakeTmdb, flatrate, genres, NETFLIX, rent, SKY, summary } from "./fake-tmdb";
import { createMovie, createScreening, resetDb, setupGroup } from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

const NOW = new Date("2026-03-01T10:00:00Z");

async function setup(providerIds: number[] = [NETFLIX]) {
  const { groupId, admin } = await setupGroup(db);
  if (providerIds.length > 0) {
    await db
      .insert(groupProviders)
      .values(
        providerIds.map((id) => ({ groupId, tmdbProviderId: id, providerName: `provider-${id}` })),
      );
  }
  return { groupId, admin };
}

const tmdbWith = () =>
  createFakeTmdb([
    { summary: summary(1, "Dune", [878]), offers: [flatrate(NETFLIX)] },
    { summary: summary(2, "Dune: Part Two", [878]), offers: [rent(NETFLIX)] },
    { summary: summary(3, "Dune Comedy", [35]), offers: [flatrate(SKY)] },
    { summary: summary(4, "Dune Nowhere", [878]), offers: [] },
  ]);

const availabilityByTitle = (page: Awaited<ReturnType<typeof browseCatalog>>) =>
  Object.fromEntries(page.items.map((item) => [item.title, item.availability]));

describe("browseCatalog: search", () => {
  it("marks each result by what the group's services offer", async () => {
    const { groupId } = await setup([NETFLIX]);
    const tmdb = tmdbWith();
    const page = await browseCatalog(
      db,
      tmdb.client,
      { groupId, query: "dune", page: 1 },
      { now: NOW },
    );

    expect(page.mode).toBe("search");
    expect(availabilityByTitle(page)).toEqual({
      Dune: "ELIGIBLE",
      "Dune: Part Two": "NOT_AVAILABLE",
      "Dune Comedy": "NOT_AVAILABLE",
      "Dune Nowhere": "NOT_AVAILABLE",
    });
    expect(page.items[0].offers).toEqual([flatrate(NETFLIX)]);
  });

  it("reads the runtime of new movies once and carries the TMDB vote", async () => {
    const { groupId } = await setup([NETFLIX]);
    const tmdb = tmdbWith();
    const input = { groupId, query: "dune", page: 1 };

    const first = await browseCatalog(db, tmdb.client, input, { now: NOW });
    expect(first.items.every((item) => item.runtimeMinutes === 120)).toBe(true);
    expect(first.items.every((item) => item.voteAverage === 7.5)).toBe(true);
    expect(tmdb.calls.details.sort()).toEqual([1, 2, 3, 4]);

    await browseCatalog(db, tmdb.client, input, { now: NOW });
    expect(tmdb.calls.details).toHaveLength(4);
  });

  it("still lists the movies, without a runtime, when the details cannot be read", async () => {
    const { groupId } = await setup([NETFLIX]);
    const tmdb = tmdbWith();
    tmdb.failDetails();

    const page = await browseCatalog(
      db,
      tmdb.client,
      { groupId, query: "dune", page: 1 },
      { now: NOW },
    );
    expect(page.items).toHaveLength(4);
    expect(page.items.every((item) => item.runtimeMinutes === null)).toBe(true);
  });

  it("carries the director and the first billed actors once the details are known", async () => {
    const { groupId } = await setup([NETFLIX]);
    const tmdb = tmdbWith();
    const input = { groupId, query: "dune comedy", page: 1 };
    await browseCatalog(db, tmdb.client, input, { now: NOW });
    await db
      .update(movies)
      .set({
        extras: {
          tagline: null,
          voteAverage: null,
          voteCount: 0,
          originalLanguage: null,
          countries: [],
          directors: ["A", "B", "C"],
          writers: [],
          cast: ["1", "2", "3", "4", "5"].map((name) => ({ name, character: null })),
          trailerKey: null,
          fallbackOverview: null,
        },
      })
      .where(eq(movies.tmdbId, 3));

    const [item] = (await browseCatalog(db, tmdb.client, input, { now: NOW })).items;
    expect(item.directors).toEqual(["A", "B"]);
    expect(item.cast).toEqual(["1", "2", "3"]);
  });

  it("counts rentals only when the group enabled them", async () => {
    const { groupId } = await setup([NETFLIX]);
    await db
      .update(groupSettings)
      .set({ includeRentals: true })
      .where(eq(groupSettings.groupId, groupId));
    const page = await browseCatalog(
      db,
      tmdbWith().client,
      { groupId, query: "part two", page: 1 },
      { now: NOW },
    );
    expect(availabilityByTitle(page)).toEqual({ "Dune: Part Two": "ELIGIBLE" });
  });

  it("never calls a movie available when its availability could not be checked", async () => {
    const { groupId } = await setup([NETFLIX]);
    const tmdb = tmdbWith();
    tmdb.failWatchProviders();
    const page = await browseCatalog(
      db,
      tmdb.client,
      { groupId, query: "dune", page: 1 },
      { now: NOW },
    );
    expect(page.items).toHaveLength(4);
    expect(new Set(page.items.map((i) => i.availability))).toEqual(new Set(["UNKNOWN"]));
  });

  it("flags movies already watched and the current selection, even if they stream", async () => {
    const { groupId } = await setup([NETFLIX]);
    const tmdb = createFakeTmdb([
      { summary: summary(1, "Dune"), offers: [flatrate(NETFLIX)] },
      { summary: summary(2, "Dune Two"), offers: [flatrate(NETFLIX)] },
      { summary: summary(3, "Dune Three"), offers: [flatrate(NETFLIX)] },
    ]);
    const rows = await upsertMovieSummaries(db, [summary(1, "Dune"), summary(2, "Dune Two")], NOW);
    const byTmdb = (id: number) => rows.find((r) => r.tmdbId === id)?.id ?? "";
    await createScreening(db, { groupId, movieId: byTmdb(1), status: "WATCHED", watchedAt: NOW });
    await createScreening(db, { groupId, movieId: byTmdb(2), status: "POSTPONED" });

    const page = await browseCatalog(
      db,
      tmdb.client,
      { groupId, query: "dune", page: 1 },
      { now: NOW },
    );
    expect(availabilityByTitle(page)).toEqual({
      Dune: "WATCHED",
      "Dune Two": "ACTIVE",
      "Dune Three": "ELIGIBLE",
    });
  });

  it("filters a page of results by genre", async () => {
    const { groupId } = await setup([NETFLIX, SKY]);
    const page = await browseCatalog(
      db,
      tmdbWith().client,
      { groupId, query: "dune", page: 1, genreId: 35 },
      { now: NOW },
    );
    expect(page.items.map((i) => i.title)).toEqual(["Dune Comedy"]);
  });

  it("passes the release year to TMDB", async () => {
    const { groupId } = await setup([NETFLIX]);
    const tmdb = tmdbWith();
    await browseCatalog(
      db,
      tmdb.client,
      { groupId, query: "dune", page: 1, year: 2014 },
      { now: NOW },
    );
    expect(tmdb.calls.search[0]).toMatchObject({ query: "dune", year: 2014 });
  });

  it("stores the movies it shows, without erasing details it already had", async () => {
    const { groupId } = await setup([NETFLIX]);
    const tmdb = tmdbWith();
    await ensureMovieDetails(db, tmdb.client, 1, { now: NOW });
    await browseCatalog(db, tmdb.client, { groupId, query: "dune", page: 1 }, { now: NOW });

    const rows = await db.select().from(movies);
    expect(rows).toHaveLength(4);
    const dune = rows.find((r) => r.tmdbId === 1);
    expect(dune?.runtimeMinutes).toBe(120);
    expect(dune?.genres).toEqual([genres[0]]);
  });

  it("fails loudly, instead of showing nothing, when TMDB search is down", async () => {
    const { groupId } = await setup([NETFLIX]);
    const tmdb = tmdbWith();
    tmdb.failSearch();
    await expect(
      browseCatalog(db, tmdb.client, { groupId, query: "dune", page: 1 }, { now: NOW }),
    ).rejects.toBeInstanceOf(TmdbError);
  });
});

describe("browseCatalog: discover", () => {
  it("browses what the group's services offer and checks every result", async () => {
    const { groupId } = await setup([NETFLIX]);
    const tmdb = tmdbWith();
    tmdb.discoverReturnsEverything();
    const page = await browseCatalog(db, tmdb.client, { groupId, page: 1 }, { now: NOW });

    expect(page.mode).toBe("discover");
    expect(tmdb.calls.discover[0]).toMatchObject({
      region: "IT",
      providerIds: [NETFLIX],
      monetizationTypes: ["flatrate"],
    });
    // TMDB handed back everything; our own check keeps only what is not ruled out.
    expect(availabilityByTitle(page)).toEqual({ Dune: "ELIGIBLE" });
  });

  it("hides what discover returns but the group cannot stream", async () => {
    const { groupId } = await setup([NETFLIX]);
    const tmdb = tmdbWith();
    tmdb.discoverReturnsEverything();
    const page = await browseCatalog(db, tmdb.client, { groupId, page: 1 }, { now: NOW });
    expect(page.items.map((i) => i.title)).toEqual(["Dune"]);
  });

  it("keeps a movie whose availability could not be checked, as unknown", async () => {
    const { groupId } = await setup([NETFLIX]);
    const tmdb = tmdbWith();
    tmdb.discoverReturnsEverything();
    tmdb.failWatchProvidersFor(2);
    const page = await browseCatalog(db, tmdb.client, { groupId, page: 1 }, { now: NOW });
    expect(availabilityByTitle(page)).toEqual({ Dune: "ELIGIBLE", "Dune: Part Two": "UNKNOWN" });
  });

  it("still shows non-streaming results in text search", async () => {
    const { groupId } = await setup([NETFLIX]);
    const tmdb = tmdbWith();
    const page = await browseCatalog(
      db,
      tmdb.client,
      { groupId, query: "dune", page: 1 },
      { now: NOW },
    );
    expect(availabilityByTitle(page)).toMatchObject({ "Dune Nowhere": "NOT_AVAILABLE" });
  });

  it("asks for rentals too when the group allows them", async () => {
    const { groupId } = await setup([NETFLIX]);
    await db
      .update(groupSettings)
      .set({ includeRentals: true })
      .where(eq(groupSettings.groupId, groupId));
    const tmdb = tmdbWith();
    await browseCatalog(db, tmdb.client, { groupId, page: 1 }, { now: NOW });
    expect(tmdb.calls.discover[0].monetizationTypes).toEqual(["flatrate", "rent", "buy"]);
  });

  it("shows nothing, and says why, when no streaming service is configured", async () => {
    const { groupId } = await setup([]);
    const tmdb = tmdbWith();
    const page = await browseCatalog(db, tmdb.client, { groupId, page: 1 }, { now: NOW });
    expect(page).toMatchObject({ items: [], providersConfigured: false });
    expect(tmdb.calls.discover).toHaveLength(0);
  });
});

describe("getMovieDetail and ensureMovieDetails", () => {
  it("stores runtime and genres and reports the group's availability", async () => {
    const { groupId } = await setup([NETFLIX]);
    const tmdb = tmdbWith();
    const detail = await getMovieDetail(db, tmdb.client, { groupId, tmdbId: 1 }, { now: NOW });

    expect(detail.availability).toBe("ELIGIBLE");
    expect(detail.movie).toMatchObject({ title: "Dune", runtimeMinutes: 120, genres: [genres[0]] });
    expect(detail.allOffers).toEqual([flatrate(NETFLIX)]);
  });

  it("reuses stored details for a week, then refreshes them", async () => {
    const tmdb = tmdbWith();
    await ensureMovieDetails(db, tmdb.client, 1, { now: NOW });
    await ensureMovieDetails(db, tmdb.client, 1, {
      now: new Date(NOW.getTime() + METADATA_TTL_MS - 1000),
    });
    expect(tmdb.calls.details).toEqual([1]);

    await ensureMovieDetails(db, tmdb.client, 1, {
      now: new Date(NOW.getTime() + METADATA_TTL_MS + 1000),
    });
    expect(tmdb.calls.details).toEqual([1, 1]);
  });

  it("serves the stored copy when TMDB is down, but not for a movie we never had", async () => {
    const tmdb = tmdbWith();
    const first = await ensureMovieDetails(db, tmdb.client, 1, { now: NOW });
    tmdb.failDetails();
    const stale = await ensureMovieDetails(db, tmdb.client, 1, {
      now: new Date(NOW.getTime() + 2 * METADATA_TTL_MS),
    });
    expect(stale.id).toBe(first.id);
    await expect(ensureMovieDetails(db, tmdb.client, 2, { now: NOW })).rejects.toBeInstanceOf(
      TmdbError,
    );
  });

  it("reports a movie TMDB does not know", async () => {
    const { groupId } = await setup([NETFLIX]);
    await expect(
      getMovieDetail(db, tmdbWith().client, { groupId, tmdbId: 999 }, { now: NOW }),
    ).rejects.toMatchObject({
      kind: "not_found",
    });
  });

  it("marks a watched movie as such on its page", async () => {
    const { groupId } = await setup([NETFLIX]);
    const movie = await createMovie(db, "Dune");
    await db
      .update(movies)
      .set({ tmdbId: 1, runtimeMinutes: 120, metadataUpdatedAt: NOW })
      .where(eq(movies.id, movie.id));
    await createScreening(db, { groupId, movieId: movie.id, status: "WATCHED", watchedAt: NOW });
    const detail = await getMovieDetail(
      db,
      tmdbWith().client,
      { groupId, tmdbId: 1 },
      { now: NOW },
    );
    expect(detail.availability).toBe("WATCHED");
  });
});

describe("movie details: English plot", () => {
  it("refreshes a movie stored before the English plot was kept, once", async () => {
    const tmdb = createFakeTmdb([{ summary: summary(1, "Dune"), offers: [] }]);
    await db.insert(movies).values({
      tmdbId: 1,
      title: "Dune",
      originalTitle: "Dune",
      runtimeMinutes: 120,
      metadataUpdatedAt: NOW,
      extras: {
        tagline: null,
        voteAverage: null,
        voteCount: 0,
        originalLanguage: null,
        countries: [],
        directors: [],
        writers: [],
        cast: [],
        trailerKey: null,
      } as never,
    });

    await ensureMovieDetails(db, tmdb.client, 1, { now: NOW });
    await ensureMovieDetails(db, tmdb.client, 1, { now: NOW });
    expect(tmdb.calls.details).toEqual([1]);
  });
});

describe("browseCatalog: filters", () => {
  it("passes sort, rating, runtime and language to TMDB when browsing", async () => {
    const { groupId } = await setup([NETFLIX]);
    const tmdb = tmdbWith();
    await browseCatalog(
      db,
      tmdb.client,
      {
        groupId,
        page: 1,
        sort: "rating",
        minRating: 7,
        maxRuntimeMinutes: 120,
        language: "it",
      },
      { now: NOW },
    );
    expect(tmdb.calls.discover[0]).toMatchObject({
      sort: "rating",
      minRating: 7,
      maxRuntimeMinutes: 120,
      language: "it",
    });
  });

  it("trims the results of a text search by language, rating and runtime", async () => {
    const { groupId } = await setup([NETFLIX]);
    const tmdb = createFakeTmdb([
      { summary: { ...summary(1, "Dune"), originalLanguage: "it" }, offers: [flatrate(NETFLIX)] },
      { summary: { ...summary(2, "Dune Two"), voteAverage: 5 }, offers: [flatrate(NETFLIX)] },
      {
        summary: summary(3, "Dune Long"),
        offers: [flatrate(NETFLIX)],
        runtimeMinutes: 200,
      },
    ]);
    const search = (filters: object) =>
      browseCatalog(db, tmdb.client, { groupId, query: "dune", page: 1, ...filters }, { now: NOW });

    expect((await search({ language: "it" })).items.map((i) => i.title)).toEqual(["Dune"]);
    expect((await search({ minRating: 7 })).items.map((i) => i.title).sort()).toEqual([
      "Dune",
      "Dune Long",
    ]);
    expect((await search({ maxRuntimeMinutes: 150 })).items.map((i) => i.title).sort()).toEqual([
      "Dune",
      "Dune Two",
    ]);
  });
});

describe("browseCatalog: pages of two TMDB pages", () => {
  const pages = (perPage: number, count: number) =>
    Array.from({ length: count }, (_, p) =>
      Array.from({ length: perPage }, (_, i) =>
        summary(p * perPage + i + 1, `Film ${p * perPage + i + 1}`),
      ),
    );
  const offersFor = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      summary: summary(i + 1, `Film ${i + 1}`),
      offers: [flatrate(NETFLIX)],
    }));

  async function browse(page: number, tmdbPages: ReturnType<typeof pages>) {
    const { groupId } = await setup([NETFLIX]);
    const tmdb = createFakeTmdb(offersFor(tmdbPages.flat().length));
    tmdb.setDiscoverPages(tmdbPages);
    const result = await browseCatalog(db, tmdb.client, { groupId, page }, { now: NOW });
    return { result, tmdb };
  }

  it("joins TMDB pages 1 and 2 on page 1, and 3 and 4 on page 2", async () => {
    const tmdbPages = pages(3, 5);
    const first = await browse(1, tmdbPages);
    expect(first.result.items.map((i) => i.tmdbId)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(first.tmdb.calls.discover.map((f) => f.page)).toEqual([1, 2]);

    await resetDb(db);
    const second = await browse(2, tmdbPages);
    expect(second.result.items.map((i) => i.tmdbId)).toEqual([7, 8, 9, 10, 11, 12]);
    expect(second.tmdb.calls.discover.map((f) => f.page)).toEqual([3, 4]);
  });

  it("counts two TMDB pages as one, and reads only one at the end", async () => {
    const tmdbPages = pages(3, 5);
    const last = await browse(3, tmdbPages);
    expect(last.result.totalPages).toBe(3);
    expect(last.result.items.map((i) => i.tmdbId)).toEqual([13, 14, 15]);
    expect(last.tmdb.calls.discover.map((f) => f.page)).toEqual([5]);
  });

  it("never lists a movie twice when TMDB repeats it across the two pages", async () => {
    const tmdbPages = [
      [summary(1, "Film 1"), summary(2, "Film 2")],
      [summary(2, "Film 2"), summary(3, "Film 3")],
    ];
    const { result } = await browse(1, tmdbPages);
    expect(result.items.map((i) => i.tmdbId)).toEqual([1, 2, 3]);
  });

  it("does not change text search, which stays one TMDB page per page", async () => {
    const { groupId } = await setup([NETFLIX]);
    const tmdb = tmdbWith();
    await browseCatalog(db, tmdb.client, { groupId, query: "dune", page: 2 }, { now: NOW });
    expect(tmdb.calls.search.map((s) => s.page)).toEqual([2]);
  });
});
