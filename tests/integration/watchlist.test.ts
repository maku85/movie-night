import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { groupProviders, memberships, watchlistEntries } from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { browseCatalog, getMovieDetail } from "@/services/catalog-service";
import { setFeature } from "@/services/feature-service";
import { removeMember } from "@/services/membership-service";
import { ensureMovieDetails } from "@/services/movie-service";
import {
  addToWatchlist,
  exportMyWatchlist,
  getMemberWatchlist,
  getMyWatchlist,
  getSharedPool,
  getWatchlistCounts,
  importWatchlist,
  removeFromWatchlist,
} from "@/services/watchlist-service";
import { createFakeTmdb, flatrate, NETFLIX, rent, SKY, summary } from "./fake-tmdb";
import {
  addMemberProfile,
  createProfile,
  createScreening,
  raceAgainstOpenTransaction,
  resetDb,
  setupGroup,
} from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

const NOW = new Date("2026-03-01T10:00:00Z");
const HOUR = 60 * 60 * 1000;

const DUNE = 1;
const ARRIVAL = 2;
const RENT_ONLY = 3;
const SKY_ONLY = 4;

function tmdbWithMovies() {
  return createFakeTmdb([
    { summary: summary(DUNE, "Dune"), offers: [flatrate(NETFLIX)] },
    { summary: summary(ARRIVAL, "Arrival"), offers: [flatrate(NETFLIX)] },
    { summary: summary(RENT_ONLY, "Rent Only"), offers: [rent(NETFLIX)] },
    { summary: summary(SKY_ONLY, "Sky Only"), offers: [flatrate(SKY)] },
  ]);
}

async function setup() {
  const { groupId, admin } = await setupGroup(db);
  await db
    .insert(groupProviders)
    .values({ groupId, tmdbProviderId: NETFLIX, providerName: "Netflix" });
  const anna = await addMemberProfile(db, groupId, "MEMBER", "Anna");
  const marco = await addMemberProfile(db, groupId, "MEMBER", "Marco");
  return { groupId, admin, anna, marco, tmdb: tmdbWithMovies() };
}

async function codeOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  return (error as DomainError).code;
}

const entries = () => db.select().from(watchlistEntries);

describe("addToWatchlist", () => {
  it("adds an eligible movie and stores its details", async () => {
    const { anna, tmdb } = await setup();
    const result = await addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW });

    expect(result.created).toBe(true);
    const [entry] = await entries();
    expect(entry).toMatchObject({ profileId: anna.profile.id, movieId: result.movieId });
    expect(entry.groupId).toBe(anna.actor.groupId);
  });

  it("is harmless to propose the same movie twice: one entry, one vote", async () => {
    const { anna, tmdb } = await setup();
    await addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW });
    const again = await addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW });

    expect(again.created).toBe(false);
    expect(await entries()).toHaveLength(1);
    const { candidates } = await getSharedPool(db, tmdb.client, anna.actor, { now: NOW });
    expect(candidates[0].weight).toBe(1);
  });

  it("cannot inflate the weight with simultaneous requests", async () => {
    const { anna, tmdb } = await setup();
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW }),
      ),
    );
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(await entries()).toHaveLength(1);
    const { candidates } = await getSharedPool(db, tmdb.client, anna.actor, { now: NOW });
    expect(candidates.map((c) => c.weight)).toEqual([1]);
  });

  it("refuses a movie that is not on the group's services", async () => {
    const { anna, tmdb } = await setup();
    expect(await codeOf(addToWatchlist(db, tmdb.client, anna.actor, SKY_ONLY, { now: NOW }))).toBe(
      "MOVIE_NOT_AVAILABLE",
    );
    expect(await entries()).toHaveLength(0);
  });

  it("does not take a rental for a subscription", async () => {
    const { anna, tmdb } = await setup();
    expect(await codeOf(addToWatchlist(db, tmdb.client, anna.actor, RENT_ONLY, { now: NOW }))).toBe(
      "MOVIE_NOT_AVAILABLE",
    );
  });

  it("refuses when availability cannot be verified", async () => {
    const { anna, tmdb } = await setup();
    tmdb.failWatchProviders();
    expect(await codeOf(addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW }))).toBe(
      "CATALOG_UNAVAILABLE",
    );
    expect(await entries()).toHaveLength(0);
  });

  it("refuses a movie the group already watched", async () => {
    const { groupId, anna, tmdb } = await setup();
    const movie = await ensureMovieDetails(db, tmdb.client, DUNE, { now: NOW });
    await createScreening(db, { groupId, movieId: movie.id, status: "WATCHED", watchedAt: NOW });
    expect(await codeOf(addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW }))).toBe(
      "MOVIE_ALREADY_WATCHED",
    );
  });

  it("refuses the movie that is currently selected, selected or postponed", async () => {
    for (const status of ["SELECTED", "POSTPONED"] as const) {
      await resetDb(db);
      const { groupId, anna, tmdb } = await setup();
      const movie = await ensureMovieDetails(db, tmdb.client, DUNE, { now: NOW });
      await createScreening(db, { groupId, movieId: movie.id, status });
      expect(await codeOf(addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW }))).toBe(
        "MOVIE_ALREADY_SELECTED",
      );
    }
  });

  it("refuses people who are not members", async () => {
    const { groupId, tmdb } = await setup();
    const stranger = await createProfile(db, "Stranger");
    expect(
      await codeOf(
        addToWatchlist(db, tmdb.client, { groupId, profileId: stranger.id }, DUNE, { now: NOW }),
      ),
    ).toBe("NOT_A_MEMBER");
    expect(await entries()).toHaveLength(0);
  });

  it("cannot slip a proposal in while that movie is being selected", async () => {
    const { groupId, anna, tmdb } = await setup();
    const movie = await ensureMovieDetails(db, tmdb.client, DUNE, { now: NOW });

    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await tx.execute(sql`SELECT id FROM groups WHERE id = ${groupId} FOR UPDATE`);
        await createScreening(tx, { groupId, movieId: movie.id, status: "SELECTED" });
      },
      () => addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW }),
    );

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("MOVIE_ALREADY_SELECTED");
    expect(await entries()).toHaveLength(0);
  });
});

describe("removeFromWatchlist", () => {
  it("removes the caller's own proposal", async () => {
    const { anna, tmdb } = await setup();
    const { movieId } = await addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW });
    expect(await removeFromWatchlist(db, anna.actor, movieId)).toEqual({ removed: true });
    expect(await entries()).toHaveLength(0);
    expect(await removeFromWatchlist(db, anna.actor, movieId)).toEqual({ removed: false });
  });

  it("can never touch another member's proposal", async () => {
    const { anna, marco, tmdb } = await setup();
    const { movieId } = await addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW });
    await addToWatchlist(db, tmdb.client, marco.actor, ARRIVAL, { now: NOW });

    expect(await removeFromWatchlist(db, marco.actor, movieId)).toEqual({ removed: false });

    const left = await entries();
    expect(left).toHaveLength(2);
    expect(left.some((e) => e.profileId === anna.profile.id && e.movieId === movieId)).toBe(true);
  });

  it("only removes the caller's vote when two members proposed the same movie", async () => {
    const { anna, marco, tmdb } = await setup();
    const { movieId } = await addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW });
    await addToWatchlist(db, tmdb.client, marco.actor, DUNE, { now: NOW });

    await removeFromWatchlist(db, anna.actor, movieId);
    const { candidates } = await getSharedPool(db, tmdb.client, marco.actor, { now: NOW });
    expect(candidates[0].proposers.map((p) => p.displayName)).toEqual(["Marco"]);
  });

  it("refuses people who are not members", async () => {
    const { groupId, anna, tmdb } = await setup();
    const { movieId } = await addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW });
    const stranger = await createProfile(db, "Stranger");
    expect(
      await codeOf(removeFromWatchlist(db, { groupId, profileId: stranger.id }, movieId)),
    ).toBe("NOT_A_MEMBER");
    expect(await entries()).toHaveLength(1);
  });
});

describe("exportMyWatchlist and importWatchlist", () => {
  it("exports only the caller's own proposals", async () => {
    const { anna, marco, tmdb } = await setup();
    await addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW });
    await addToWatchlist(db, tmdb.client, marco.actor, ARRIVAL, { now: NOW });

    const file = await exportMyWatchlist(db, anna.actor, { now: NOW });
    expect(file.movies.map((m) => m.tmdbId)).toEqual([DUNE]);
  });

  it("restores an exported list in an empty group", async () => {
    const { anna, marco, tmdb } = await setup();
    await addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW });
    await addToWatchlist(db, tmdb.client, anna.actor, ARRIVAL, { now: NOW });
    const file = await exportMyWatchlist(db, anna.actor, { now: NOW });

    const results = await importWatchlist(
      db,
      tmdb.client,
      marco.actor,
      file.movies.map((m) => m.tmdbId),
      { now: NOW },
    );
    expect(results.map((r) => r.status)).toEqual(["ADDED", "ADDED"]);
    const mine = await getMyWatchlist(db, tmdb.client, marco.actor, { now: NOW });
    expect(mine.map((i) => i.movie.tmdbId).sort()).toEqual([DUNE, ARRIVAL]);
  });

  it("holds imported movies to the eligibility rules and reports each outcome", async () => {
    const { anna, tmdb } = await setup();
    await addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW });

    const results = await importWatchlist(
      db,
      tmdb.client,
      anna.actor,
      [DUNE, ARRIVAL, SKY_ONLY, 999, ARRIVAL],
      { now: NOW },
    );
    expect(results).toEqual([
      { tmdbId: DUNE, status: "ALREADY" },
      { tmdbId: ARRIVAL, status: "ADDED" },
      { tmdbId: SKY_ONLY, status: "SKIPPED" },
      { tmdbId: 999, status: "FAILED" },
    ]);
    expect(await entries()).toHaveLength(2);
  });

  it("refuses someone who is not a member", async () => {
    const { anna, tmdb } = await setup();
    const outsider = { ...anna.actor, profileId: (await createProfile(db, "Eve")).id };
    expect(await codeOf(importWatchlist(db, tmdb.client, outsider, [DUNE], { now: NOW }))).toBe(
      "NOT_A_MEMBER",
    );
    expect(await codeOf(exportMyWatchlist(db, outsider))).toBe("NOT_A_MEMBER");
  });
});

describe("getSharedPool", () => {
  it("counts distinct proposers and orders by weight, then title", async () => {
    const { admin, anna, marco, tmdb } = await setup();
    await addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW });
    await addToWatchlist(db, tmdb.client, marco.actor, DUNE, { now: NOW });
    await addToWatchlist(db, tmdb.client, admin, DUNE, { now: NOW });
    await addToWatchlist(db, tmdb.client, anna.actor, ARRIVAL, { now: NOW });

    const { candidates, excluded } = await getSharedPool(db, tmdb.client, anna.actor, { now: NOW });
    expect(candidates.map((c) => [c.movie.title, c.weight])).toEqual([
      ["Dune", 3],
      ["Arrival", 1],
    ]);
    expect(candidates[0].proposers.map((p) => p.displayName)).toEqual(["Admin", "Anna", "Marco"]);
    expect(excluded).toEqual([]);
  });

  it("a removed member no longer counts, and their sole proposals leave the pool", async () => {
    const { admin, anna, marco, tmdb } = await setup();
    await addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW });
    await addToWatchlist(db, tmdb.client, marco.actor, DUNE, { now: NOW });
    await addToWatchlist(db, tmdb.client, marco.actor, ARRIVAL, { now: NOW });

    await removeMember(db, admin, { membershipId: marco.membership.id });

    const { candidates } = await getSharedPool(db, tmdb.client, anna.actor, { now: NOW });
    expect(candidates.map((c) => [c.movie.title, c.weight])).toEqual([["Dune", 1]]);
    expect(candidates[0].proposers.map((p) => p.displayName)).toEqual(["Anna"]);
  });

  it("lists proposals that cannot be drawn apart, with the reason", async () => {
    const { groupId, anna, tmdb } = await setup();
    await addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW });
    await addToWatchlist(db, tmdb.client, anna.actor, ARRIVAL, { now: NOW });
    const dune = await ensureMovieDetails(db, tmdb.client, DUNE, { now: NOW });

    tmdb.setOffers(ARRIVAL, []);
    await createScreening(db, { groupId, movieId: dune.id, status: "SELECTED" });

    const { candidates, excluded } = await getSharedPool(db, tmdb.client, anna.actor, {
      now: new Date(NOW.getTime() + 13 * HOUR),
    });
    expect(candidates).toEqual([]);
    expect(excluded.map((e) => [e.movie.title, e.availability])).toEqual([
      ["Arrival", "NOT_AVAILABLE"],
      ["Dune", "ACTIVE"],
    ]);
  });

  it("hides watched movies altogether", async () => {
    const { groupId, anna, tmdb } = await setup();
    const { movieId } = await addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW });
    await createScreening(db, { groupId, movieId, status: "WATCHED", watchedAt: NOW });

    const pool = await getSharedPool(db, tmdb.client, anna.actor, { now: NOW });
    expect(pool.candidates).toEqual([]);
    expect(pool.excluded).toEqual([]);
    expect(await getMyWatchlist(db, tmdb.client, anna.actor, { now: NOW })).toEqual([]);
  });

  it("refreshes availability once the cache expires, and not before", async () => {
    const { anna, tmdb } = await setup();
    await addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW });
    const callsAfterAdd = tmdb.calls.watchProviders.length;

    await getSharedPool(db, tmdb.client, anna.actor, { now: new Date(NOW.getTime() + 11 * HOUR) });
    expect(tmdb.calls.watchProviders).toHaveLength(callsAfterAdd);

    tmdb.setOffers(DUNE, [flatrate(SKY)]);
    const later = await getSharedPool(db, tmdb.client, anna.actor, {
      now: new Date(NOW.getTime() + 13 * HOUR),
    });
    expect(later.candidates).toEqual([]);
    expect(later.excluded[0].availability).toBe("NOT_AVAILABLE");
  });

  it("never lists a proposal as drawable when availability cannot be checked", async () => {
    const { anna, tmdb } = await setup();
    await addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW });
    tmdb.failWatchProviders();
    const pool = await getSharedPool(db, tmdb.client, anna.actor, {
      now: new Date(NOW.getTime() + 13 * HOUR),
    });
    expect(pool.candidates).toEqual([]);
    expect(pool.excluded[0].availability).toBe("UNKNOWN");
  });

  it("is reserved to members", async () => {
    const { groupId, tmdb } = await setup();
    const stranger = await createProfile(db, "Stranger");
    expect(await codeOf(getSharedPool(db, tmdb.client, { groupId, profileId: stranger.id }))).toBe(
      "NOT_A_MEMBER",
    );
  });
});

describe("getMyWatchlist and getMemberWatchlist", () => {
  it("shows only the caller's proposals, newest first, with their state", async () => {
    const { anna, marco, tmdb } = await setup();
    await addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW });
    await addToWatchlist(db, tmdb.client, marco.actor, ARRIVAL, { now: NOW });
    await addToWatchlist(db, tmdb.client, anna.actor, ARRIVAL, { now: NOW });

    const mine = await getMyWatchlist(db, tmdb.client, anna.actor, { now: NOW });
    expect(mine.map((i) => i.movie.title)).toEqual(["Arrival", "Dune"]);
    expect(mine[0].proposers.map((p) => p.displayName)).toEqual(["Anna", "Marco"]);
    expect(mine.every((i) => i.availability === "ELIGIBLE")).toBe(true);
  });

  it("keeps a proposal visible, flagged, when the movie stops being available", async () => {
    const { anna, tmdb } = await setup();
    await addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW });
    tmdb.setOffers(DUNE, []);
    const [item] = await getMyWatchlist(db, tmdb.client, anna.actor, {
      now: new Date(NOW.getTime() + 13 * HOUR),
    });
    expect(item.availability).toBe("NOT_AVAILABLE");
  });

  it("lets any member read another member's proposals", async () => {
    const { anna, marco, tmdb } = await setup();
    await addToWatchlist(db, tmdb.client, marco.actor, ARRIVAL, { now: NOW });

    const result = await getMemberWatchlist(db, tmdb.client, anna.actor, marco.profile.id, {
      now: NOW,
    });
    expect(result.member.displayName).toBe("Marco");
    expect(result.items.map((i) => i.movie.title)).toEqual(["Arrival"]);
  });

  it("does not know people who are not (or no longer) in the group", async () => {
    const { admin, anna, marco, tmdb } = await setup();
    const stranger = await createProfile(db, "Stranger");
    expect(await codeOf(getMemberWatchlist(db, tmdb.client, anna.actor, stranger.id))).toBe(
      "NOT_FOUND",
    );

    await removeMember(db, admin, { membershipId: marco.membership.id });
    expect(await codeOf(getMemberWatchlist(db, tmdb.client, anna.actor, marco.profile.id))).toBe(
      "NOT_FOUND",
    );
  });

  it("is reserved to members", async () => {
    const { groupId, anna, tmdb } = await setup();
    const stranger = await createProfile(db, "Stranger");
    const outsider = { groupId, profileId: stranger.id };
    expect(await codeOf(getMyWatchlist(db, tmdb.client, outsider))).toBe("NOT_A_MEMBER");
    expect(await codeOf(getMemberWatchlist(db, tmdb.client, outsider, anna.profile.id))).toBe(
      "NOT_A_MEMBER",
    );
  });
});

describe("anonymous proposals (ANONYMOUS_PROPOSALS)", () => {
  async function anonymousSetup() {
    const world = await setup();
    await addToWatchlist(db, world.tmdb.client, world.anna.actor, DUNE, { now: NOW });
    await addToWatchlist(db, world.tmdb.client, world.marco.actor, DUNE, { now: NOW });
    await addToWatchlist(db, world.tmdb.client, world.marco.actor, ARRIVAL, { now: NOW });
    await setFeature(db, world.admin, "ANONYMOUS_PROPOSALS", { enabled: true });
    return world;
  }

  it("has no shared list for members: it is refused and not even counted", async () => {
    const { anna, tmdb } = await anonymousSetup();
    expect(await codeOf(getSharedPool(db, tmdb.client, anna.actor, { now: NOW }))).toBe(
      "FORBIDDEN",
    );
    expect(await getWatchlistCounts(db, anna.actor)).toEqual({ mine: 1, shared: null });
  });

  it("lets an admin see the shared list with names, and counts it", async () => {
    const { admin, tmdb } = await anonymousSetup();
    const { candidates } = await getSharedPool(db, tmdb.client, admin, { now: NOW });
    expect(candidates.find((c) => c.movie.title === "Dune")).toMatchObject({
      proposers: [{ displayName: "Anna" }, { displayName: "Marco" }],
      hiddenProposers: 0,
    });
    expect((await getWatchlistCounts(db, admin)).shared).toBe(2);
  });

  it("lets an admin read another member's list, with names, but not on their own list", async () => {
    const { admin, anna, marco, tmdb } = await anonymousSetup();
    const theirs = await getMemberWatchlist(db, tmdb.client, admin, marco.profile.id, {
      now: NOW,
    });
    expect(theirs.items.map((i) => i.movie.title).sort()).toEqual(["Arrival", "Dune"]);
    expect(theirs.items.find((i) => i.movie.title === "Dune")).toMatchObject({
      proposers: [{ displayName: "Anna" }, { displayName: "Marco" }],
      hiddenProposers: 0,
    });
    await addToWatchlist(db, tmdb.client, admin, DUNE, { now: NOW });
    const [mine] = await getMyWatchlist(db, tmdb.client, admin, { now: NOW });
    expect(mine).toMatchObject({
      proposers: [{ displayName: expect.any(String) }],
      hiddenProposers: 2,
    });
    expect(anna.profile.id).toBeDefined();
  });

  it("hides them in the catalog and on the movie page too", async () => {
    const { groupId, anna, tmdb } = await anonymousSetup();
    const page = await browseCatalog(
      db,
      tmdb.client,
      { groupId, viewerProfileId: anna.profile.id, query: "dune", page: 1 },
      { now: NOW },
    );
    expect(page.items.find((i) => i.tmdbId === DUNE)).toMatchObject({
      proposers: [{ displayName: "Anna" }],
      hiddenProposers: 1,
    });

    const detail = await getMovieDetail(
      db,
      tmdb.client,
      { groupId, tmdbId: ARRIVAL },
      { now: NOW },
    );
    expect(detail).toMatchObject({ proposers: [], hiddenProposers: 1 });
  });

  it("refuses to show another member's proposals, but not the viewer's own", async () => {
    const { anna, marco, tmdb } = await anonymousSetup();
    expect(await codeOf(getMemberWatchlist(db, tmdb.client, anna.actor, marco.profile.id))).toBe(
      "FORBIDDEN",
    );
    const own = await getMemberWatchlist(db, tmdb.client, anna.actor, anna.profile.id, {
      now: NOW,
    });
    expect(own.items.map((i) => i.movie.title)).toEqual(["Dune"]);
  });

  it("names the proposers once the movie is the current screening's", async () => {
    const { groupId, anna, tmdb } = await anonymousSetup();
    const [dune] = (await getMyWatchlist(db, tmdb.client, anna.actor, { now: NOW })).map(
      (i) => i.movie,
    );
    await createScreening(db, { groupId, movieId: dune.id });

    const detail = await getMovieDetail(
      db,
      tmdb.client,
      { groupId, viewerProfileId: anna.profile.id, tmdbId: DUNE },
      { now: NOW },
    );
    expect(detail).toMatchObject({
      proposers: [{ displayName: "Anna" }, { displayName: "Marco" }],
      hiddenProposers: 0,
    });
  });

  it("names everyone again when the feature is turned off", async () => {
    const { admin, anna, tmdb } = await anonymousSetup();
    await setFeature(db, admin, "ANONYMOUS_PROPOSALS", { enabled: false });
    const { candidates } = await getSharedPool(db, tmdb.client, anna.actor, { now: NOW });
    expect(candidates[0]).toMatchObject({
      proposers: [{ displayName: "Anna" }, { displayName: "Marco" }],
      hiddenProposers: 0,
    });
  });
});

describe("getWatchlistCounts", () => {
  it("counts my proposals and every proposed movie once, leaving out watched movies", async () => {
    const { groupId, anna, marco, tmdb } = await setup();
    await addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW });
    await addToWatchlist(db, tmdb.client, marco.actor, DUNE, { now: NOW });
    await addToWatchlist(db, tmdb.client, anna.actor, ARRIVAL, { now: NOW });
    await addToWatchlist(db, tmdb.client, marco.actor, ARRIVAL, { now: NOW });
    expect(await getWatchlistCounts(db, anna.actor)).toEqual({ mine: 2, shared: 2 });
    expect(await getWatchlistCounts(db, marco.actor)).toEqual({ mine: 2, shared: 2 });

    // The proposals stay in the table, but the lists no longer show the movie, so neither do the tabs.
    const dune = await ensureMovieDetails(db, tmdb.client, DUNE, { now: NOW });
    await createScreening(db, { groupId, movieId: dune.id, status: "WATCHED", watchedAt: NOW });
    expect(await getWatchlistCounts(db, anna.actor)).toEqual({ mine: 1, shared: 1 });
    expect((await getMyWatchlist(db, tmdb.client, anna.actor, { now: NOW })).length).toBe(1);
  });

  it("is reserved to members", async () => {
    const { groupId } = await setup();
    const stranger = await createProfile(db, "Stranger");
    expect(await codeOf(getWatchlistCounts(db, { groupId, profileId: stranger.id }))).toBe(
      "NOT_A_MEMBER",
    );
  });
});

describe("database guarantees behind the rules", () => {
  it("rejects a proposal from someone who is not a member, even bypassing the service", async () => {
    const { groupId, tmdb } = await setup();
    const stranger = await createProfile(db, "Stranger");
    const movie = await ensureMovieDetails(db, tmdb.client, DUNE, { now: NOW });
    await expect(
      db.insert(watchlistEntries).values({ groupId, profileId: stranger.id, movieId: movie.id }),
    ).rejects.toMatchObject({ cause: { code: "23503" } });
  });

  it("deletes a member's proposals together with the membership", async () => {
    const { anna, tmdb } = await setup();
    await addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW });
    await db.delete(memberships).where(eq(memberships.id, anna.membership.id));
    expect(await entries()).toHaveLength(0);
  });
});
