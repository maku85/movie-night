import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  groupProviders,
  movieAvailabilityCache,
  movieAvailabilityChecks,
  movies,
  screeningEvents,
} from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { setAttendance } from "@/services/attendance-service";
import { setFeature } from "@/services/feature-service";
import { removeMember } from "@/services/membership-service";
import { setRating } from "@/services/ratings-service";
import { markScreeningWatched } from "@/services/screening-service";
import { getGroupStats } from "@/services/stats-service";
import { addMemberProfile, createMovie, createScreening, resetDb, setupGroup } from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

const NOW = new Date("2026-03-01T10:00:00Z");
const NETFLIX = 8;

async function codeOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  return (error as DomainError).code;
}

/** A movie with a runtime and genres, cached as offered on Netflix unless told otherwise. */
async function movieWith(
  title: string,
  { runtime, genres, cachedOn }: { runtime: number | null; genres: string[]; cachedOn?: number },
) {
  const movie = await createMovie(db, title);
  await db
    .update(movies)
    .set({
      runtimeMinutes: runtime,
      genres: genres.map((name, i) => ({ id: name.length * 100 + i, name })),
    })
    .where(eq(movies.id, movie.id));
  if (cachedOn !== undefined) {
    const expiresAt = new Date(NOW.getTime() + 3_600_000);
    await db
      .insert(movieAvailabilityChecks)
      .values({ movieId: movie.id, region: "IT", hasOffers: true, checkedAt: NOW, expiresAt });
    await db.insert(movieAvailabilityCache).values({
      movieId: movie.id,
      region: "IT",
      providerId: cachedOn,
      monetizationType: "flatrate",
      checkedAt: NOW,
      expiresAt,
    });
  }
  return movie;
}

async function selectedBy(
  screeningId: string,
  proposers: { profileId: string; displayName: string }[],
) {
  await db.insert(screeningEvents).values({
    screeningId,
    eventType: "SELECTED",
    newStatus: "SELECTED",
    payload: { proposers },
  });
}

describe("WATCHED event: platform", () => {
  it("records the group's providers that offered the movie, from the cache", async () => {
    const { groupId, admin } = await setupGroup(db);
    await db.insert(groupProviders).values([
      { groupId, tmdbProviderId: NETFLIX, providerName: "Netflix" },
      { groupId, tmdbProviderId: 9, providerName: "Prime Video" },
    ]);
    const movie = await movieWith("Dune", { runtime: 155, genres: [], cachedOn: NETFLIX });
    const other = await movieWith("Heat", { runtime: 170, genres: [] });
    const first = await createScreening(db, { groupId, movieId: movie.id });
    await markScreeningWatched(db, admin, first.id, {}, { now: NOW });
    // Nothing cached for this one: an empty list, never a guess.
    const second = await createScreening(db, { groupId, movieId: other.id });
    await markScreeningWatched(db, admin, second.id, {}, { now: NOW });

    const events = await db
      .select()
      .from(screeningEvents)
      .where(eq(screeningEvents.eventType, "WATCHED"));
    const providersOf = (id: string) =>
      (events.find((e) => e.screeningId === id)?.payload as { providers?: unknown } | undefined)
        ?.providers;
    expect(providersOf(first.id)).toEqual([{ id: NETFLIX, name: "Netflix" }]);
    expect(providersOf(second.id)).toEqual([]);
  });
});

describe("getGroupStats", () => {
  it("needs the feature, and a member of the group", async () => {
    const { groupId, admin } = await setupGroup(db);
    expect(await codeOf(getGroupStats(db, admin))).toBe("FEATURE_DISABLED");
    await setFeature(db, admin, "STATS", { enabled: true });
    expect(await getGroupStats(db, admin)).toMatchObject({ screenings: 0, topAttendees: null });
    const stranger = { groupId, profileId: crypto.randomUUID() };
    expect(await codeOf(getGroupStats(db, stranger))).toBe("NOT_A_MEMBER");
  });

  it("counts only watched screenings", async () => {
    const { groupId, admin } = await setupGroup(db);
    await setFeature(db, admin, "STATS", { enabled: true });
    const watched = await movieWith("Dune", {
      runtime: 120,
      genres: ["Dramma"],
      cachedOn: NETFLIX,
    });
    const cancelled = await movieWith("Heat", { runtime: 100, genres: ["Dramma"] });
    const active = await movieWith("Se7en", { runtime: 90, genres: ["Horror"] });
    const a = await createScreening(db, { groupId, movieId: watched.id });
    await markScreeningWatched(db, admin, a.id, {}, { now: NOW });
    await createScreening(db, { groupId, movieId: cancelled.id, status: "CANCELLED" });
    await createScreening(db, { groupId, movieId: active.id });

    const stats = await getGroupStats(db, admin);
    expect(stats.screenings).toBe(1);
    expect(stats.totalMinutes).toBe(120);
    expect(stats.genres.map((g) => g.name)).toEqual(["Dramma"]);
  });

  it("reports films without a runtime and platforms never recorded", async () => {
    const { groupId, admin } = await setupGroup(db);
    await setFeature(db, admin, "STATS", { enabled: true });
    const known = await movieWith("Dune", { runtime: 100, genres: [] });
    const unknown = await movieWith("Heat", { runtime: null, genres: [] });
    const old = await createScreening(db, {
      groupId,
      movieId: known.id,
      status: "WATCHED",
      watchedAt: new Date("2026-01-01T20:00:00Z"),
    });
    await db.insert(screeningEvents).values({
      screeningId: old.id,
      eventType: "WATCHED",
      newStatus: "WATCHED",
      payload: { watchedAt: "2026-01-01T20:00:00.000Z" },
    });
    const recent = await createScreening(db, { groupId, movieId: unknown.id });
    await markScreeningWatched(db, admin, recent.id, {}, { now: NOW });

    const stats = await getGroupStats(db, admin);
    expect(stats).toMatchObject({
      screenings: 2,
      totalMinutes: 100,
      withoutRuntime: 1,
      unknownPlatform: 2,
    });
    expect(stats.providers).toEqual([]);
  });

  it("names the proposers from the snapshot, also after the member was removed", async () => {
    const { groupId, admin } = await setupGroup(db);
    const anna = await addMemberProfile(db, groupId, "MEMBER", "Anna");
    await setFeature(db, admin, "STATS", { enabled: true });
    const movie = await movieWith("Dune", { runtime: 100, genres: [] });
    const screening = await createScreening(db, { groupId, movieId: movie.id });
    await selectedBy(screening.id, [{ profileId: anna.profile.id, displayName: "Anna" }]);
    await markScreeningWatched(db, admin, screening.id, {}, { now: NOW });
    await removeMember(db, admin, { membershipId: anna.membership.id });

    const stats = await getGroupStats(db, admin);
    expect(stats.luckyProposers).toEqual([{ key: anna.profile.id, name: "Anna", count: 1 }]);
  });

  it("adds attendance and rating averages only while those features are on", async () => {
    const { groupId, admin } = await setupGroup(db);
    const anna = await addMemberProfile(db, groupId, "MEMBER", "Anna");
    const marco = await addMemberProfile(db, groupId, "MEMBER", "Marco");
    await setFeature(db, admin, "STATS", { enabled: true });
    await setFeature(db, admin, "ATTENDANCE", { enabled: true });
    await setFeature(db, admin, "RATINGS", { enabled: true });
    const movie = await movieWith("Dune", { runtime: 100, genres: ["Dramma"] });
    const screening = await createScreening(db, { groupId, movieId: movie.id });
    await setAttendance(db, anna.actor, screening.id, "YES");
    await setAttendance(db, marco.actor, screening.id, "MAYBE");
    await markScreeningWatched(db, admin, screening.id, {}, { now: NOW });
    await setRating(db, anna.actor, screening.id, { score: 4 });

    const stats = await getGroupStats(db, admin);
    expect(stats.topAttendees).toEqual([{ key: anna.profile.id, name: "Anna", count: 1 }]);
    expect(stats.genres[0]).toMatchObject({ name: "Dramma", films: 1, averageScore: 4 });

    // Back off: the data stays, the page stops showing it.
    await setFeature(db, admin, "RATINGS", { enabled: false });
    expect((await getGroupStats(db, admin)).genres[0].averageScore).toBeNull();
    await setFeature(db, admin, "ATTENDANCE", { enabled: false });
    expect((await getGroupStats(db, admin)).topAttendees).toBeNull();
  });
});
