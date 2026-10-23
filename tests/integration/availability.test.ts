import { and, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { movieAvailabilityCache, movieAvailabilityChecks } from "@/lib/db/schema";
import { AVAILABILITY_TTL_MS, getOffersForMovies } from "@/services/availability-service";
import { upsertMovieSummaries } from "@/services/movie-service";
import { createFakeTmdb, flatrate, NETFLIX, PRIME, rent, SKY, summary } from "./fake-tmdb";
import { resetDb } from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

const T0 = new Date("2026-03-01T10:00:00Z");
const later = (ms: number) => new Date(T0.getTime() + ms);
const HOUR = 60 * 60 * 1000;

async function setup(offers = [flatrate(NETFLIX), rent(SKY)]) {
  const tmdb = createFakeTmdb([{ summary: summary(1, "Dune"), offers }]);
  const [row] = await upsertMovieSummaries(db, [summary(1, "Dune")], T0);
  return { tmdb, row };
}

const offersOf = async (
  tmdb: ReturnType<typeof createFakeTmdb>,
  row: { id: string; tmdbId: number },
  now: Date,
) => (await getOffersForMovies(db, tmdb.client, [row], { region: "IT", now })).get(row.id);

describe("getOffersForMovies", () => {
  it("fetches from TMDB the first time and stores every offer", async () => {
    const { tmdb, row } = await setup();
    expect(await offersOf(tmdb, row, T0)).toEqual([flatrate(NETFLIX), rent(SKY)]);
    expect(tmdb.calls.watchProviders).toEqual([1]);

    const stored = await db.select().from(movieAvailabilityCache);
    expect(stored.map((o) => `${o.providerId}:${o.monetizationType}`).sort()).toEqual([
      "29:rent",
      "8:flatrate",
    ]);
    expect(stored[0].region).toBe("IT");
    expect(stored[0].expiresAt.getTime() - T0.getTime()).toBe(AVAILABILITY_TTL_MS);
  });

  it("answers from the cache while it is fresh", async () => {
    const { tmdb, row } = await setup();
    await offersOf(tmdb, row, T0);
    const again = await offersOf(tmdb, row, later(11 * HOUR));
    expect(again).toHaveLength(2);
    expect(again).toContainEqual(flatrate(NETFLIX));
    expect(tmdb.calls.watchProviders).toHaveLength(1);
  });

  it("asks TMDB again after twelve hours and replaces the old offers", async () => {
    const { tmdb, row } = await setup();
    await offersOf(tmdb, row, T0);

    tmdb.setOffers(1, [flatrate(PRIME)]);
    expect(await offersOf(tmdb, row, later(12 * HOUR))).toEqual([flatrate(PRIME)]);
    expect(tmdb.calls.watchProviders).toHaveLength(2);

    const stored = await db.select().from(movieAvailabilityCache);
    expect(stored.map((o) => o.providerId)).toEqual([PRIME]);
  });

  it("remembers that a movie was checked and has no offers", async () => {
    const { tmdb, row } = await setup([]);
    expect(await offersOf(tmdb, row, T0)).toEqual([]);
    expect(await offersOf(tmdb, row, later(HOUR))).toEqual([]);
    expect(tmdb.calls.watchProviders).toHaveLength(1);

    const [check] = await db.select().from(movieAvailabilityChecks);
    expect(check.hasOffers).toBe(false);
    expect(await db.select().from(movieAvailabilityCache)).toHaveLength(0);
  });

  it("does not take a missing cache entry as proof of anything", async () => {
    const { tmdb, row } = await setup();
    expect(await db.select().from(movieAvailabilityChecks)).toHaveLength(0);
    await offersOf(tmdb, row, T0);
    expect(tmdb.calls.watchProviders).toHaveLength(1);
  });

  it("returns null, not stale data, when TMDB is down and nothing fresh is cached", async () => {
    const { tmdb, row } = await setup();
    tmdb.failWatchProviders();
    expect(await offersOf(tmdb, row, T0)).toBeNull();

    tmdb.failWatchProviders(false);
    await offersOf(tmdb, row, T0);
    tmdb.failWatchProviders();
    expect(await offersOf(tmdb, row, later(13 * HOUR))).toBeNull();
  });

  it("keeps the previous cache untouched when a refresh fails", async () => {
    const { tmdb, row } = await setup();
    await offersOf(tmdb, row, T0);
    tmdb.failWatchProviders();
    await offersOf(tmdb, row, later(13 * HOUR));
    expect(await db.select().from(movieAvailabilityCache)).toHaveLength(2);
  });

  it("still answers for the other movies when one check fails", async () => {
    const tmdb = createFakeTmdb([
      { summary: summary(1, "Dune"), offers: [flatrate(NETFLIX)] },
      { summary: summary(2, "Arrival"), offers: [flatrate(PRIME)] },
    ]);
    const rows = await upsertMovieSummaries(db, [summary(1, "Dune"), summary(2, "Arrival")], T0);
    tmdb.failWatchProvidersFor(2);

    const result = await getOffersForMovies(db, tmdb.client, rows, { region: "IT", now: T0 });
    const byTmdb = (tmdbId: number) => result.get(rows.find((r) => r.tmdbId === tmdbId)?.id ?? "");
    expect(byTmdb(1)).toEqual([flatrate(NETFLIX)]);
    expect(byTmdb(2)).toBeNull();
  });

  it("keeps regions apart", async () => {
    const { tmdb, row } = await setup();
    await getOffersForMovies(db, tmdb.client, [row], { region: "IT", now: T0 });
    await getOffersForMovies(db, tmdb.client, [row], { region: "FR", now: T0 });
    expect(tmdb.calls.watchProviders).toHaveLength(2);
    const checks = await db
      .select()
      .from(movieAvailabilityChecks)
      .where(eq(movieAvailabilityChecks.movieId, row.id));
    expect(checks.map((c) => c.region).sort()).toEqual(["FR", "IT"]);
  });

  it("survives many simultaneous refreshes of the same movie", async () => {
    const { tmdb, row } = await setup();
    const results = await Promise.all(Array.from({ length: 8 }, () => offersOf(tmdb, row, T0)));
    for (const offers of results) expect(offers).toHaveLength(2);

    const stored = await db
      .select()
      .from(movieAvailabilityCache)
      .where(
        and(eq(movieAvailabilityCache.movieId, row.id), eq(movieAvailabilityCache.region, "IT")),
      );
    expect(stored).toHaveLength(2);
    expect(await db.select().from(movieAvailabilityChecks)).toHaveLength(1);
  });

  it("handles an empty list without touching anything", async () => {
    const tmdb = createFakeTmdb();
    expect((await getOffersForMovies(db, tmdb.client, [], { region: "IT" })).size).toBe(0);
  });
});
