import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  groupFeatures,
  groupProviders,
  groupSettings,
  movies,
  screeningEvents,
  screenings,
  watchlistEntries,
} from "@/lib/db/schema";
import { lockGroup } from "@/lib/db/transaction";
import { DomainError } from "@/lib/errors";
import { setFeature } from "@/services/feature-service";
import { listScreeningHistory } from "@/services/screening-service";
import { drawMovie } from "@/services/selection-service";
import { addToWatchlist } from "@/services/watchlist-service";
import { createFakeTmdb, flatrate, NETFLIX, summary } from "./fake-tmdb";
import {
  addMemberProfile,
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
const SCIFI = 878;
const COMEDY = 35;

// Watched in the past
const OLD_COMEDY = 1;
const OLD_SCIFI = 2;
// Proposed
const SCIFI_A = 10;
const COMEDY_A = 11;
const COMEDY_B = 12;
const SCIFI_B = 13;
const SCIFI_C = 14;

const CATALOG: [number, string, number][] = [
  [OLD_COMEDY, "Old Comedy", COMEDY],
  [OLD_SCIFI, "Old Scifi", SCIFI],
  [SCIFI_A, "Scifi A", SCIFI],
  [COMEDY_A, "Comedy A", COMEDY],
  [COMEDY_B, "Comedy B", COMEDY],
  [SCIFI_B, "Scifi B", SCIFI],
  [SCIFI_C, "Scifi C", SCIFI],
];

function tmdb() {
  return createFakeTmdb(
    CATALOG.map(([id, title, genre]) => ({
      summary: summary(id, title, [genre]),
      offers: [flatrate(NETFLIX)],
      runtimeMinutes: 100,
    })),
  );
}

async function setup({
  proposals,
  method = "WEIGHTED",
  varietyOn = true,
}: {
  /** One proposal each, by a different member, so every base weight is 1. */
  proposals: number[];
  method?: "WEIGHTED" | "UNIFORM";
  varietyOn?: boolean;
}) {
  const { groupId, admin } = await setupGroup(db);
  await db
    .insert(groupProviders)
    .values({ groupId, tmdbProviderId: NETFLIX, providerName: "Netflix" });
  await db
    .update(groupSettings)
    .set({ selectionMethod: method })
    .where(eq(groupSettings.groupId, groupId));
  const anna = await addMemberProfile(db, groupId, "MEMBER", "Anna");
  const marco = await addMemberProfile(db, groupId, "MEMBER", "Marco");
  const fake = tmdb();
  if (varietyOn) {
    await setFeature(db, admin, "VARIETY", { enabled: true });
  }
  const proposers = [admin, anna.actor, marco.actor];
  for (const [index, id] of [OLD_COMEDY, OLD_SCIFI, ...proposals].entries()) {
    await addToWatchlist(db, fake.client, proposers[index % 3], id, { now: NOW });
  }
  return { groupId, admin, anna, marco, fake };
}

type World = Awaited<ReturnType<typeof setup>>;

async function movieId(tmdbId: number) {
  const [row] = await db.select({ id: movies.id }).from(movies).where(eq(movies.tmdbId, tmdbId));
  return row.id;
}

/** An evening that was watched `daysAgo` days before NOW, without going through a draw. */
async function watched(world: World, tmdbId: number, daysAgo: number) {
  await createScreening(db, {
    groupId: world.groupId,
    movieId: await movieId(tmdbId),
    status: "WATCHED",
    watchedAt: new Date(NOW.getTime() - daysAgo * 24 * 60 * 60 * 1000),
  });
}

const ticketOf = (ticket: number) => (max: number) => ticket % max;

async function codeOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  return (error as DomainError).code;
}

/** Plays every ticket from 0 to `tickets - 1` and counts the wins by title. */
async function tally(world: World, tickets: number, input: { avoidRepeats?: boolean } = {}) {
  const wins: Record<string, number> = {};
  for (let ticket = 0; ticket < tickets; ticket++) {
    const outcome = await drawMovie(db, world.fake.client, world.admin, input, {
      now: NOW,
      randomInt: ticketOf(ticket),
    });
    if (outcome.outcome !== "SELECTED") {
      throw new Error(`Expected a movie, got ${outcome.outcome}`);
    }
    wins[outcome.screening.title] = (wins[outcome.screening.title] ?? 0) + 1;
    await db.delete(screenings).where(eq(screenings.id, outcome.screening.id));
  }
  return wins;
}

async function selectedPayload(groupId: string) {
  const [event] = await db
    .select({ payload: screeningEvents.payload })
    .from(screeningEvents)
    .innerJoin(screenings, eq(screenings.id, screeningEvents.screeningId))
    .where(eq(screenings.groupId, groupId));
  return event.payload as Record<string, unknown>;
}

describe("anti-repetition in the draw", () => {
  it("makes the movies of other genres twice as likely after a sci-fi evening", async () => {
    // Proposals: Old Comedy and Old Scifi (watched below), then Scifi A, Comedy A, Comedy B.
    const world = await setup({ proposals: [SCIFI_A, COMEDY_A, COMEDY_B] });
    await watched(world, OLD_SCIFI, 1);
    await watched(world, OLD_COMEDY, 30);
    await setFeature(db, world.admin, "VARIETY", { config: { recentCount: 1, factor: 2 } });

    // Weights 1 (Scifi A, repeats), 2 (Comedy A), 2 (Comedy B): five tickets in all.
    expect(await tally(world, 5)).toEqual({ "Scifi A": 1, "Comedy A": 2, "Comedy B": 2 });
  });

  it("takes the factor and the number of evenings from the options", async () => {
    const world = await setup({ proposals: [SCIFI_A, COMEDY_A] });
    await watched(world, OLD_SCIFI, 1);
    await watched(world, OLD_COMEDY, 30);
    await setFeature(db, world.admin, "VARIETY", { config: { recentCount: 1, factor: 4 } });
    expect(await tally(world, 5)).toEqual({ "Scifi A": 1, "Comedy A": 4 });

    // With both evenings counting, both genres are recent and the weights stay equal.
    await setFeature(db, world.admin, "VARIETY", { config: { recentCount: 2, factor: 4 } });
    expect(await tally(world, 2)).toEqual({ "Scifi A": 1, "Comedy A": 1 });
  });

  it("does not use an evening older than the last N, whatever the order it was created in", async () => {
    const world = await setup({ proposals: [SCIFI_A, COMEDY_A] });
    // The sci-fi evening is the recent one even though it was inserted first.
    await watched(world, OLD_SCIFI, 1);
    await watched(world, OLD_COMEDY, 30);
    await setFeature(db, world.admin, "VARIETY", { config: { recentCount: 1, factor: 2 } });
    const wins = await tally(world, 3);
    expect(wins).toEqual({ "Scifi A": 1, "Comedy A": 2 });
  });

  it("ignores a genre that is in most of the pool", async () => {
    const world = await setup({ proposals: [SCIFI_A, SCIFI_B, SCIFI_C, COMEDY_A] });
    await watched(world, OLD_SCIFI, 1);
    await watched(world, OLD_COMEDY, 30);
    await setFeature(db, world.admin, "VARIETY", { config: { recentCount: 1, factor: 2 } });
    // Sci-fi is in three of four candidates: every weight stays 1.
    expect(await tally(world, 4)).toEqual({
      "Scifi A": 1,
      "Scifi B": 1,
      "Scifi C": 1,
      "Comedy A": 1,
    });
  });

  it("changes nothing before any evening was watched", async () => {
    const world = await setup({ proposals: [SCIFI_A, COMEDY_A] });
    // The two old movies are only there to be watched in the other tests.
    await db
      .delete(watchlistEntries)
      .where(
        inArray(watchlistEntries.movieId, [await movieId(OLD_COMEDY), await movieId(OLD_SCIFI)]),
      );
    expect(await tally(world, 2)).toEqual({ "Scifi A": 1, "Comedy A": 1 });
  });

  it("can be skipped for one draw", async () => {
    const world = await setup({ proposals: [SCIFI_A, COMEDY_A] });
    await watched(world, OLD_SCIFI, 1);
    await watched(world, OLD_COMEDY, 30);
    await setFeature(db, world.admin, "VARIETY", { config: { recentCount: 1, factor: 4 } });
    expect(await tally(world, 2, { avoidRepeats: false })).toEqual({
      "Scifi A": 1,
      "Comedy A": 1,
    });
    await drawMovie(
      db,
      world.fake.client,
      world.admin,
      { avoidRepeats: false },
      { now: NOW, randomInt: ticketOf(0) },
    );
    expect((await selectedPayload(world.groupId)).variety).toBeNull();
  });

  it("is refused with the uniform method, and ignored when not asked for", async () => {
    const world = await setup({ proposals: [SCIFI_A, COMEDY_A], method: "UNIFORM" });
    await watched(world, OLD_SCIFI, 1);
    await watched(world, OLD_COMEDY, 30);
    expect(
      await codeOf(
        drawMovie(db, world.fake.client, world.admin, { avoidRepeats: true }, { now: NOW }),
      ),
    ).toBe("VALIDATION_ERROR");
    expect(await db.select().from(screenings).where(eq(screenings.status, "SELECTED"))).toEqual([]);
    expect(await tally(world, 2)).toEqual({ "Scifi A": 1, "Comedy A": 1 });
  });

  it("is refused when the feature is off, and silent when not asked for", async () => {
    const world = await setup({ proposals: [SCIFI_A, COMEDY_A], varietyOn: false });
    await watched(world, OLD_SCIFI, 1);
    await watched(world, OLD_COMEDY, 30);
    expect(
      await codeOf(
        drawMovie(db, world.fake.client, world.admin, { avoidRepeats: true }, { now: NOW }),
      ),
    ).toBe("FEATURE_DISABLED");
    expect(await tally(world, 2)).toEqual({ "Scifi A": 1, "Comedy A": 1 });
  });

  it("keeps its options when it is switched off and on again", async () => {
    const world = await setup({ proposals: [SCIFI_A] });
    await setFeature(db, world.admin, "VARIETY", { config: { recentCount: 4, factor: 3 } });
    await setFeature(db, world.admin, "VARIETY", { enabled: false });
    expect((await setFeature(db, world.admin, "VARIETY", { enabled: true })).config).toEqual({
      recentCount: 4,
      factor: 3,
    });
  });

  it("rejects options out of range", async () => {
    const world = await setup({ proposals: [SCIFI_A] });
    for (const config of [{ recentCount: 6 }, { factor: 1 }, { factor: 5 }, { x: 1 }]) {
      expect(await codeOf(setFeature(db, world.admin, "VARIETY", { config }))).toBe(
        "VALIDATION_ERROR",
      );
    }
  });

  it("freezes what it did in the SELECTED event and explains it in the history", async () => {
    const world = await setup({ proposals: [SCIFI_A, COMEDY_A] });
    await watched(world, OLD_SCIFI, 1);
    await watched(world, OLD_COMEDY, 30);
    await setFeature(db, world.admin, "VARIETY", { config: { recentCount: 1, factor: 3 } });

    // Scifi A weighs 1 and Comedy A 3. The pool is ordered by movie id, so which ticket gives
    // Comedy A is not fixed: play tickets until it wins (Scifi A takes only one of the four).
    const draw = (ticket: number) =>
      drawMovie(db, world.fake.client, world.admin, {}, { now: NOW, randomInt: ticketOf(ticket) });
    let outcome = await draw(0);
    for (let ticket = 1; ticket < 4; ticket++) {
      if (outcome.outcome !== "SELECTED" || outcome.screening.title === "Comedy A") break;
      await db.delete(screenings).where(eq(screenings.id, outcome.screening.id));
      outcome = await draw(ticket);
    }
    expect(outcome.outcome === "SELECTED" && outcome.screening.title).toBe("Comedy A");

    const payload = await selectedPayload(world.groupId);
    expect(payload).toMatchObject({ weight: 3, totalWeight: 4, poolSize: 2 });
    expect(payload.variety).toMatchObject({
      applied: true,
      recentCount: 1,
      factor: 3,
      recentGenres: ["Fantascienza"],
      ignoredGenres: [],
    });
    const comedyId = await movieId(COMEDY_A);
    const scifiId = await movieId(SCIFI_A);
    expect((payload.variety as { weights: unknown[] }).weights).toEqual(
      expect.arrayContaining([
        { movieId: comedyId, base: 1, final: 3 },
        { movieId: scifiId, base: 1, final: 1 },
      ]),
    );

    // The history reads the frozen event: changing the options later does not rewrite it.
    const drawn = outcome.outcome === "SELECTED" ? outcome.screening.id : "";
    await db
      .update(screenings)
      .set({ status: "WATCHED", watchedAt: new Date(NOW.getTime() + 1000) })
      .where(eq(screenings.id, drawn));
    await setFeature(db, world.admin, "VARIETY", { config: { recentCount: 5, factor: 2 } });
    const history = await listScreeningHistory(db, world.admin);
    expect(history.items[0].varietyNote).toBe(
      "Anti-ripetizione: non ripeteva i generi recenti (Fantascienza), peso 3 invece di 1.",
    );
    expect(history.items.slice(1).every((item) => item.varietyNote === null)).toBe(true);
  });
});

describe("anti-repetition and the group lock", () => {
  it("a draw waits for an evening being watched and then counts it", async () => {
    const world = await setup({ proposals: [SCIFI_A, COMEDY_A] });
    await setFeature(db, world.admin, "VARIETY", { config: { recentCount: 1, factor: 2 } });
    const oldScifi = await movieId(OLD_SCIFI);

    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await lockGroup(tx, world.groupId);
        await createScreening(tx, {
          groupId: world.groupId,
          movieId: oldScifi,
          status: "WATCHED",
          watchedAt: NOW,
        });
      },
      () => drawMovie(db, world.fake.client, world.admin, {}, { now: NOW, randomInt: ticketOf(0) }),
    );

    expect(outcome.ok).toBe(true);
    expect((await selectedPayload(world.groupId)).variety).toMatchObject({
      applied: true,
      recentGenres: ["Fantascienza"],
    });
  });

  it("a draw waits for the feature being switched off and then refuses to apply it", async () => {
    const world = await setup({ proposals: [SCIFI_A, COMEDY_A] });
    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await lockGroup(tx, world.groupId);
        await tx
          .update(groupFeatures)
          .set({ enabled: false })
          .where(eq(groupFeatures.feature, "VARIETY"));
      },
      () =>
        drawMovie(
          db,
          world.fake.client,
          world.admin,
          { avoidRepeats: true },
          { now: NOW, randomInt: ticketOf(0) },
        ),
    );

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("FEATURE_DISABLED");
  });
});
