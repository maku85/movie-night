import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  groupFeatures,
  groupProviders,
  groupSettings,
  screeningEvents,
  screenings,
  selectionRuns,
} from "@/lib/db/schema";
import { lockGroup } from "@/lib/db/transaction";
import { DomainError } from "@/lib/errors";
import { setFeature } from "@/services/feature-service";
import { listScreeningHistory } from "@/services/screening-service";
import { drawMovie } from "@/services/selection-service";
import { announceTheme } from "@/services/theme-service";
import { addToWatchlist } from "@/services/watchlist-service";
import { createFakeTmdb, flatrate, NETFLIX, summary } from "./fake-tmdb";
import { addMemberProfile, raceAgainstOpenTransaction, resetDb, setupGroup } from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

const NOW = new Date("2026-03-01T10:00:00Z");
const SCIFI = 878;
const COMEDY = 35;

const SCIFI_A = 10;
const COMEDY_A = 11;
const COMEDY_B = 12;
const COMEDY_C = 13;
const SCIFI_COMEDY = 14;

const CATALOG: [number, string, number[]][] = [
  [SCIFI_A, "Scifi A", [SCIFI]],
  [COMEDY_A, "Comedy A", [COMEDY]],
  [COMEDY_B, "Comedy B", [COMEDY]],
  [COMEDY_C, "Comedy C", [COMEDY]],
  [SCIFI_COMEDY, "Both", [SCIFI, COMEDY]],
];

function tmdb(catalog = CATALOG) {
  return createFakeTmdb(
    catalog.map(([id, title, genreIds]) => ({
      summary: summary(id, title, genreIds),
      offers: [flatrate(NETFLIX)],
      runtimeMinutes: 100,
    })),
  );
}

/** Each proposal by the listed members, so the base weight of a movie is its number of proposers. */
async function setup({
  proposals,
  method = "WEIGHTED",
  wheelOn = true,
  catalog = CATALOG,
}: {
  proposals: [number, ("admin" | "anna" | "marco")[]][];
  method?: "WEIGHTED" | "UNIFORM";
  wheelOn?: boolean;
  catalog?: [number, string, number[]][];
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
  const fake = tmdb(catalog);
  if (wheelOn) {
    await setFeature(db, admin, "GENRE_WHEEL", { enabled: true });
  }
  const actors = { admin, anna: anna.actor, marco: marco.actor };
  for (const [id, who] of proposals) {
    for (const name of who) {
      await addToWatchlist(db, fake.client, actors[name], id, { now: NOW });
    }
  }
  return { groupId, admin, fake };
}

type World = Awaited<ReturnType<typeof setup>>;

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
async function tally(world: World, tickets: number, input: { genreWheel?: boolean } = {}) {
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

const LONE_SCIFI: [number, ("admin" | "anna" | "marco")[]][] = [
  [SCIFI_A, ["admin"]],
  [COMEDY_A, ["admin"]],
  [COMEDY_B, ["anna"]],
  [COMEDY_C, ["marco"]],
];

describe("the genre wheel in the draw", () => {
  it("gives a lone sci-fi movie the odds of the three comedies together", async () => {
    const world = await setup({ proposals: LONE_SCIFI });
    // Without the wheel every movie has one ticket in four.
    expect(await tally(world, 4)).toEqual({
      "Scifi A": 1,
      "Comedy A": 1,
      "Comedy B": 1,
      "Comedy C": 1,
    });
    // With it, two genres of three tickets each: six tickets, three of them the sci-fi movie's.
    expect(await tally(world, 6, { genreWheel: true })).toEqual({
      "Scifi A": 3,
      "Comedy A": 1,
      "Comedy B": 1,
      "Comedy C": 1,
    });
  });

  it("keeps the proposers' weights inside the genre with the weighted method", async () => {
    const world = await setup({
      proposals: [
        [SCIFI_A, ["admin"]],
        [COMEDY_A, ["admin", "anna"]],
        [COMEDY_B, ["marco"]],
      ],
    });
    expect(await tally(world, 6, { genreWheel: true })).toEqual({
      "Scifi A": 3,
      "Comedy A": 2,
      "Comedy B": 1,
    });
  });

  it("weighs every movie of a genre the same with the uniform method", async () => {
    const world = await setup({
      method: "UNIFORM",
      proposals: [
        [SCIFI_A, ["admin"]],
        [COMEDY_A, ["admin", "anna"]],
        [COMEDY_B, ["marco"]],
      ],
    });
    expect(await tally(world, 4, { genreWheel: true })).toEqual({
      "Scifi A": 2,
      "Comedy A": 1,
      "Comedy B": 1,
    });
  });

  it("puts a movie with two genres in both", async () => {
    const world = await setup({
      proposals: [
        [SCIFI_A, ["admin"]],
        [COMEDY_A, ["anna"]],
        [SCIFI_COMEDY, ["marco"]],
      ],
    });
    expect(await tally(world, 4, { genreWheel: true })).toEqual({
      Both: 2,
      "Scifi A": 1,
      "Comedy A": 1,
    });
  });

  it("is a plain draw unless it is asked for", async () => {
    const world = await setup({ proposals: LONE_SCIFI });
    const outcome = await drawMovie(db, world.fake.client, world.admin, {}, { now: NOW });
    expect(outcome.outcome).toBe("SELECTED");
    expect((await selectedPayload(world.groupId)).wheel).toBeNull();
    await db.delete(screenings);
    expect(await tally(world, 4, { genreWheel: false })).toMatchObject({ "Scifi A": 1 });
  });

  it("freezes the genre in the SELECTED event, answers with it and explains it in the history", async () => {
    const world = await setup({ proposals: LONE_SCIFI });
    // Cell order: Comedy (35) first with three tickets, then Fantascienza (878): ticket 3 is the sci-fi movie.
    const outcome = await drawMovie(
      db,
      world.fake.client,
      world.admin,
      { genreWheel: true },
      { now: NOW, randomInt: ticketOf(3) },
    );
    expect(outcome.outcome === "SELECTED" && outcome.genre).toBe("Fantascienza");
    // The animation gets every genre of the wheel, in wheel order, and the winner is one of them.
    expect(outcome.outcome === "SELECTED" && outcome.genres).toEqual(["Commedia", "Fantascienza"]);
    expect(outcome.outcome === "SELECTED" && outcome.screening.title).toBe("Scifi A");

    const payload = await selectedPayload(world.groupId);
    expect(payload).toMatchObject({ weight: 3, totalWeight: 6, poolSize: 4 });
    expect(payload.wheel).toEqual({
      baseMethod: "WEIGHTED",
      genre: { id: SCIFI, name: "Fantascienza" },
      genres: [
        { id: COMEDY, name: "Commedia", movies: 3 },
        { id: SCIFI, name: "Fantascienza", movies: 1 },
      ],
    });

    await db
      .update(screenings)
      .set({ status: "WATCHED", watchedAt: new Date(NOW.getTime() + 1000) })
      .where(eq(screenings.groupId, world.groupId));
    const history = await listScreeningHistory(db, world.admin);
    expect(history.items[0].wheelNote).toBe(
      "Ruota dei generi: è uscito «Fantascienza» (1 film in lista), uno di 2 generi con la stessa probabilità.",
    );
  });

  it("records a skipped run when no movie has a genre", async () => {
    const world = await setup({
      catalog: [[SCIFI_A, "Scifi A", []]],
      proposals: [[SCIFI_A, ["admin"]]],
    });
    const outcome = await drawMovie(
      db,
      world.fake.client,
      world.admin,
      { genreWheel: true },
      { now: NOW },
    );
    expect(outcome).toMatchObject({ outcome: "SKIPPED", reason: "NO_GENRES_FOR_WHEEL" });
    expect(await db.select().from(screenings)).toEqual([]);
    expect(
      (await db.select({ reason: selectionRuns.reason }).from(selectionRuns)).map((r) => r.reason),
    ).toEqual(["NO_GENRES_FOR_WHEEL"]);
    // Without the wheel the same proposal can be drawn.
    expect((await drawMovie(db, world.fake.client, world.admin, {}, { now: NOW })).outcome).toBe(
      "SELECTED",
    );
  });
});

describe("what the genre wheel cannot be combined with", () => {
  it("is refused when the feature is off", async () => {
    const world = await setup({ proposals: LONE_SCIFI, wheelOn: false });
    expect(
      await codeOf(
        drawMovie(db, world.fake.client, world.admin, { genreWheel: true }, { now: NOW }),
      ),
    ).toBe("FEATURE_DISABLED");
    expect(await db.select().from(screenings)).toEqual([]);
  });

  it("is refused together with the anti-repetition, even with the feature off", async () => {
    const world = await setup({ proposals: LONE_SCIFI });
    await setFeature(db, world.admin, "VARIETY", { enabled: true });
    for (const wheelOn of [true, false]) {
      await setFeature(db, world.admin, "GENRE_WHEEL", { enabled: wheelOn });
      expect(
        await codeOf(
          drawMovie(
            db,
            world.fake.client,
            world.admin,
            { genreWheel: true, avoidRepeats: true },
            { now: NOW },
          ),
        ),
      ).toBe("VALIDATION_ERROR");
    }
    expect(await db.select().from(screenings)).toEqual([]);
  });

  it("switches the anti-repetition off when it is only on by default", async () => {
    const world = await setup({ proposals: LONE_SCIFI });
    await setFeature(db, world.admin, "VARIETY", { enabled: true });
    await drawMovie(
      db,
      world.fake.client,
      world.admin,
      { genreWheel: true },
      { now: NOW, randomInt: ticketOf(0) },
    );
    const payload = await selectedPayload(world.groupId);
    expect(payload.variety).toBeNull();
    expect(payload.wheel).not.toBeNull();
  });

  it("is refused when the theme is a genre, and allowed when it is not", async () => {
    const world = await setup({ proposals: LONE_SCIFI });
    await setFeature(db, world.admin, "THEME", { enabled: true });
    await announceTheme(db, world.admin, { genres: [{ id: COMEDY, name: "Commedia" }] });
    expect(
      await codeOf(
        drawMovie(db, world.fake.client, world.admin, { genreWheel: true }, { now: NOW }),
      ),
    ).toBe("VALIDATION_ERROR");
    expect(await db.select().from(screenings)).toEqual([]);

    // A runtime limit leaves the genres open: every movie here runs 100 minutes.
    await announceTheme(db, world.admin, { maxRuntime: 120 });
    expect(await tally(world, 6, { genreWheel: true })).toMatchObject({ "Scifi A": 3 });
  });

  it("a draw waits for the feature being switched off and then refuses the wheel", async () => {
    const world = await setup({ proposals: LONE_SCIFI });
    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await lockGroup(tx, world.groupId);
        await tx
          .update(groupFeatures)
          .set({ enabled: false })
          .where(eq(groupFeatures.feature, "GENRE_WHEEL"));
      },
      () =>
        drawMovie(
          db,
          world.fake.client,
          world.admin,
          { genreWheel: true },
          { now: NOW, randomInt: ticketOf(0) },
        ),
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("FEATURE_DISABLED");
  });

  it("a draw waits for a genre theme being announced and then refuses the wheel", async () => {
    const world = await setup({ proposals: LONE_SCIFI });
    await setFeature(db, world.admin, "THEME", { enabled: true });
    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await lockGroup(tx, world.groupId);
        await tx
          .update(groupFeatures)
          .set({ config: { nextTheme: { genres: [{ id: COMEDY, name: "Commedia" }] } } })
          .where(eq(groupFeatures.feature, "THEME"));
      },
      () =>
        drawMovie(
          db,
          world.fake.client,
          world.admin,
          { genreWheel: true },
          { now: NOW, randomInt: ticketOf(0) },
        ),
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("VALIDATION_ERROR");
  });
});
