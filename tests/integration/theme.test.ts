import { readFileSync } from "node:fs";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  auditLogs,
  groupFeatures,
  groupProviders,
  movies,
  screeningEvents,
  screenings,
  selectionRuns,
} from "@/lib/db/schema";
import { lockGroup } from "@/lib/db/transaction";
import { DomainError } from "@/lib/errors";
import type { Theme } from "@/lib/validation/features";
import { setFeature } from "@/services/feature-service";
import {
  cancelScreening,
  getCurrentScreening,
  listScreeningHistory,
  markScreeningWatched,
} from "@/services/screening-service";
import { chooseMovie, drawMovie } from "@/services/selection-service";
import { announceTheme, clearTheme, drawThemeGenre, getNextTheme } from "@/services/theme-service";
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
const LATER = new Date(NOW.getTime() + 13 * 60 * 60 * 1000);

const COMEDY = 35;
const SCIFI = 878;
const COMEDY_80S = 10;
const SCIFI_80S = 11;
const COMEDY_10S = 12;
const COMEDY_NO_DATE = 13;
const SCIFI_NOT_PROPOSED = 14;

const EIGHTIES: Theme = { name: "Anni ottanta", decade: 1980 };
const COMEDIES: Theme = { genres: [{ id: COMEDY, name: "Commedia" }] };

function tmdb() {
  const movie = (
    id: number,
    title: string,
    genre: number,
    releaseDate: string | null,
    runtimeMinutes: number,
  ) => ({
    summary: { ...summary(id, title, [genre]), releaseDate },
    offers: [flatrate(NETFLIX)],
    runtimeMinutes,
  });
  return createFakeTmdb([
    movie(COMEDY_80S, "Ghostbusters", COMEDY, "1984-06-08", 105),
    movie(SCIFI_80S, "Blade Runner", SCIFI, "1982-06-25", 117),
    movie(COMEDY_10S, "The Grand Budapest Hotel", COMEDY, "2014-03-07", 99),
    movie(COMEDY_NO_DATE, "Unreleased", COMEDY, null, 90),
    movie(SCIFI_NOT_PROPOSED, "Nobody Proposed", SCIFI, "1985-01-01", 100),
  ]);
}

/** One proposal per movie, each by a different member so every weight is 1. */
async function setup({ themeOn = true }: { themeOn?: boolean } = {}) {
  const { groupId, admin } = await setupGroup(db);
  await db
    .insert(groupProviders)
    .values({ groupId, tmdbProviderId: NETFLIX, providerName: "Netflix" });
  const anna = await addMemberProfile(db, groupId, "MEMBER", "Anna");
  const marco = await addMemberProfile(db, groupId, "MEMBER", "Marco");
  const fake = tmdb();
  if (themeOn) {
    await setFeature(db, admin, "THEME", { enabled: true });
  }
  const propose = (actor: typeof admin, id: number) =>
    addToWatchlist(db, fake.client, actor, id, { now: NOW });
  await propose(admin, COMEDY_80S);
  await propose(anna.actor, SCIFI_80S);
  await propose(marco.actor, COMEDY_10S);
  await propose(marco.actor, COMEDY_NO_DATE);
  return { groupId, admin, anna, marco, fake };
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

/**
 * Draws once per ticket and returns the distinct winners. Play at least as many tickets as the
 * pool would have without the theme: an off-theme movie that leaked into the pool then wins one.
 */
async function everyWinner(
  world: Awaited<ReturnType<typeof setup>>,
  tickets = 4,
  input: { maxRuntime?: number } = {},
) {
  const winners: string[] = [];
  for (let ticket = 0; ticket < tickets; ticket++) {
    const outcome = await drawMovie(db, world.fake.client, world.admin, input, {
      now: NOW,
      randomInt: ticketOf(ticket),
    });
    expect(outcome.outcome).toBe("SELECTED");
    if (outcome.outcome === "SELECTED") {
      winners.push(outcome.screening.title);
    }
    await db.delete(screenings);
  }
  return [...new Set(winners)].sort();
}

describe("announcing a theme", () => {
  it("is for admins only, and only with the feature on", async () => {
    const world = await setup({ themeOn: false });
    expect(await codeOf(announceTheme(db, world.admin, EIGHTIES))).toBe("FEATURE_DISABLED");
    await setFeature(db, world.admin, "THEME", { enabled: true });
    expect(await codeOf(announceTheme(db, world.anna.actor, EIGHTIES))).toBe("FORBIDDEN");
    expect(await codeOf(clearTheme(db, world.anna.actor))).toBe("FORBIDDEN");
    expect(await getNextTheme(db, world.anna.actor)).toBeNull();
    await announceTheme(db, world.admin, EIGHTIES);
    expect(await getNextTheme(db, world.anna.actor)).toEqual(EIGHTIES);
  });

  it("refuses a theme without filters or with unknown keys, and keeps the old one", async () => {
    const world = await setup();
    await announceTheme(db, world.admin, EIGHTIES);
    for (const bad of [{}, { name: "Solo nome" }, { decade: 1985 }, { decade: 1980, extra: 1 }]) {
      expect(await codeOf(announceTheme(db, world.admin, bad))).toBe("VALIDATION_ERROR");
    }
    expect(await getNextTheme(db, world.admin)).toEqual(EIGHTIES);
  });

  it("replaces and clears the theme, with an audit entry each time", async () => {
    const world = await setup();
    await announceTheme(db, world.admin, EIGHTIES);
    await announceTheme(db, world.admin, COMEDIES);
    expect(await getNextTheme(db, world.admin)).toEqual(COMEDIES);
    await clearTheme(db, world.admin);
    expect(await getNextTheme(db, world.admin)).toBeNull();
    await clearTheme(db, world.admin);

    const actions = (await db.select().from(auditLogs))
      .map((log) => log.action)
      .filter((action) => action.startsWith("theme."));
    expect(actions).toEqual(["theme.announced", "theme.announced", "theme.cleared"]);
  });

  it("cannot be set through the generic feature route", async () => {
    const world = await setup();
    expect(
      await codeOf(setFeature(db, world.admin, "THEME", { config: { nextTheme: EIGHTIES } })),
    ).toBe("VALIDATION_ERROR");
    expect(await getNextTheme(db, world.admin)).toBeNull();
  });

  it("is ignored while the feature is off, and comes back when it is turned on again", async () => {
    const world = await setup();
    await announceTheme(db, world.admin, EIGHTIES);
    await setFeature(db, world.admin, "THEME", { enabled: false });
    expect(await getNextTheme(db, world.admin)).toBeNull();
    await setFeature(db, world.admin, "THEME", { enabled: true });
    expect(await getNextTheme(db, world.admin)).toEqual(EIGHTIES);
  });

  it("cannot change while a screening is active, but can after it is cancelled", async () => {
    const world = await setup();
    await announceTheme(db, world.admin, EIGHTIES);
    const drawn = await drawMovie(db, world.fake.client, world.admin, {}, { now: NOW });
    if (drawn.outcome !== "SELECTED") throw new Error("expected a selection");

    expect(await codeOf(announceTheme(db, world.admin, COMEDIES))).toBe("THEME_LOCKED");
    expect(await codeOf(clearTheme(db, world.admin))).toBe("THEME_LOCKED");
    expect(await getNextTheme(db, world.admin)).toEqual(EIGHTIES);

    await cancelScreening(db, world.admin, drawn.screening.id, { reason: "Assenze" });
    await announceTheme(db, world.admin, COMEDIES);
    expect(await getNextTheme(db, world.admin)).toEqual(COMEDIES);
  });
});

describe("drawMovie under a theme", () => {
  it("never picks a movie outside the theme, whatever the ticket", async () => {
    const world = await setup();
    await announceTheme(db, world.admin, EIGHTIES);
    expect(await everyWinner(world)).toEqual(["Blade Runner", "Ghostbusters"]);
  });

  it("with a genre, picks only that genre; a movie with no release date still fits", async () => {
    const world = await setup();
    await announceTheme(db, world.admin, COMEDIES);
    expect(await everyWinner(world)).toEqual([
      "Ghostbusters",
      "The Grand Budapest Hotel",
      "Unreleased",
    ]);
  });

  it("leaves out a movie with no release date when the theme is a decade", async () => {
    const world = await setup();
    await announceTheme(db, world.admin, { decade: 2010 });
    expect(await everyWinner(world)).toEqual(["The Grand Budapest Hotel"]);
  });

  it("combines the filters: all of them must be met", async () => {
    const world = await setup();
    await announceTheme(db, world.admin, { genres: COMEDIES.genres, decade: 1980 });
    expect(await everyWinner(world)).toEqual(["Ghostbusters"]);
  });

  it("adds the draw's maximum runtime to the theme", async () => {
    const world = await setup();
    await announceTheme(db, world.admin, COMEDIES);
    // Ghostbusters is a comedy but runs 105 minutes.
    expect(await everyWinner(world, 4, { maxRuntime: 100 })).toEqual([
      "The Grand Budapest Hotel",
      "Unreleased",
    ]);
  });

  it("blames the runtime, not the theme, when only the runtime empties the pool", async () => {
    const world = await setup();
    await announceTheme(db, world.admin, EIGHTIES);
    const outcome = await drawMovie(
      db,
      world.fake.client,
      world.admin,
      { maxRuntime: 100 },
      { now: NOW },
    );
    expect(outcome).toMatchObject({ outcome: "SKIPPED", reason: "NO_CANDIDATES_FOR_RUNTIME" });
    const [run] = await db.select().from(selectionRuns);
    expect(run).toMatchObject({ status: "SKIPPED", reason: "NO_CANDIDATES_FOR_RUNTIME" });
  });

  it("refuses a maximum runtime in the theme: it belongs to each draw", async () => {
    const world = await setup();
    expect(await codeOf(announceTheme(db, world.admin, { decade: 1980, maxRuntime: 100 }))).toBe(
      "VALIDATION_ERROR",
    );
  });

  it("migration 0022 takes the runtime out of an announced theme, and withdraws a theme left empty", async () => {
    const world = await setup();
    const migration = readFileSync(
      path.resolve(
        import.meta.dirname,
        "../../src/lib/db/migrations/0022_theme_without_runtime.sql",
      ),
      "utf8",
    );
    const store = (nextTheme: unknown) =>
      db
        .update(groupFeatures)
        .set({ config: { nextTheme } })
        .where(eq(groupFeatures.groupId, world.groupId));
    const stored = async () =>
      (await db.select().from(groupFeatures).where(eq(groupFeatures.groupId, world.groupId)))[0]
        .config;

    await store({ name: "Corti", decade: 1980, maxRuntime: 90 });
    await db.execute(sql.raw(migration));
    expect(await stored()).toEqual({ nextTheme: { name: "Corti", decade: 1980 } });
    expect(await getNextTheme(db, world.admin)).toEqual({ name: "Corti", decade: 1980 });

    await store({ name: "Corti", maxRuntime: 90 });
    await db.execute(sql.raw(migration));
    expect(await stored()).toEqual({});
    expect(await getNextTheme(db, world.admin)).toBeNull();
  });

  it("freezes the theme in the SELECTED event, and shows it on the current screening", async () => {
    const world = await setup();
    await announceTheme(db, world.admin, EIGHTIES);
    const outcome = await drawMovie(db, world.fake.client, world.admin, {}, { now: NOW });
    if (outcome.outcome !== "SELECTED") throw new Error("expected a selection");

    const [event] = await db
      .select()
      .from(screeningEvents)
      .where(eq(screeningEvents.eventType, "SELECTED"));
    expect((event.payload as { theme?: unknown }).theme).toEqual(EIGHTIES);
    expect((await getCurrentScreening(db, world.admin))?.theme).toEqual(EIGHTIES);
  });

  it("records no theme when there is none, or when the feature is off", async () => {
    const world = await setup();
    const none = await drawMovie(db, world.fake.client, world.admin, {}, { now: NOW });
    if (none.outcome !== "SELECTED") throw new Error("expected a selection");
    expect((await getCurrentScreening(db, world.admin))?.theme).toBeNull();
    await cancelScreening(db, world.admin, none.screening.id, { reason: "Prova" });

    await announceTheme(db, world.admin, EIGHTIES);
    await setFeature(db, world.admin, "THEME", { enabled: false });
    // Off: all four proposals are in the pool, so the ticket after the themed ones can win.
    expect(await everyWinner(world)).toContain("The Grand Budapest Hotel");
  });

  it("skips with a reason of its own when nothing fits, and says how many would have", async () => {
    const world = await setup();
    await announceTheme(db, world.admin, { decade: 1960 });
    const outcome = await drawMovie(db, world.fake.client, world.admin, {}, { now: NOW });
    expect(outcome).toMatchObject({
      outcome: "SKIPPED",
      reason: "NO_CANDIDATES_FOR_THEME",
      eligibleWithoutTheme: 4,
    });
    expect(await db.select().from(screenings)).toHaveLength(0);
    const [run] = await db.select().from(selectionRuns);
    expect(run).toMatchObject({ status: "SKIPPED", reason: "NO_CANDIDATES_FOR_THEME" });
  });

  it("keeps the usual reason when the pool is empty even without the theme", async () => {
    const { groupId, admin } = await setupGroup(db);
    await db
      .insert(groupProviders)
      .values({ groupId, tmdbProviderId: NETFLIX, providerName: "Netflix" });
    await setFeature(db, admin, "THEME", { enabled: true });
    await announceTheme(db, admin, EIGHTIES);
    const outcome = await drawMovie(db, tmdb().client, admin, {}, { now: NOW });
    expect(outcome).toMatchObject({ outcome: "SKIPPED", reason: "NO_ELIGIBLE_CANDIDATES" });
  });

  it("does not blame the theme when a movie that fits could not be checked", async () => {
    const world = await setup();
    await announceTheme(db, world.admin, EIGHTIES);
    world.fake.failWatchProviders();
    // The cached availability has expired by now, so every movie is checked again and fails.
    expect(await codeOf(drawMovie(db, world.fake.client, world.admin, {}, { now: LATER }))).toBe(
      "CATALOG_UNAVAILABLE",
    );
    const [run] = await db.select().from(selectionRuns);
    expect(run).toMatchObject({ status: "FAILED", reason: "AVAILABILITY_UNVERIFIED" });
  });

  it("ignores a movie off theme that could not be checked", async () => {
    const world = await setup();
    await announceTheme(db, world.admin, EIGHTIES);
    world.fake.failWatchProvidersFor(COMEDY_10S);
    const outcome = await drawMovie(
      db,
      world.fake.client,
      world.admin,
      {},
      { now: LATER, randomInt: ticketOf(0) },
    );
    expect(outcome.outcome).toBe("SELECTED");
  });
});

describe("the life of the theme", () => {
  async function drawnUnderTheme() {
    const world = await setup();
    await announceTheme(db, world.admin, EIGHTIES);
    const outcome = await drawMovie(db, world.fake.client, world.admin, {}, { now: NOW });
    if (outcome.outcome !== "SELECTED") throw new Error("expected a selection");
    return { world, screening: outcome.screening };
  }

  it("is used up when the themed evening is watched, and shows in the history", async () => {
    const { world, screening } = await drawnUnderTheme();
    await markScreeningWatched(db, world.admin, screening.id, {}, { now: NOW });

    expect(await getNextTheme(db, world.admin)).toBeNull();
    const cleared = (await db.select().from(auditLogs)).filter((l) => l.action === "theme.cleared");
    expect(cleared).toHaveLength(1);
    expect(cleared[0].details).toMatchObject({ reason: "WATCHED" });
    const history = await listScreeningHistory(db, world.admin);
    expect(history.items[0].theme).toEqual(EIGHTIES);
  });

  it("stays when the screening is cancelled, and the next draw still respects it", async () => {
    const { world, screening } = await drawnUnderTheme();
    await cancelScreening(db, world.admin, screening.id, { reason: "Assenze" });
    expect(await getNextTheme(db, world.admin)).toEqual(EIGHTIES);
    expect(await everyWinner(world)).toEqual(["Blade Runner", "Ghostbusters"]);
  });

  it("is not touched by a choice by hand: the evening has no theme and the theme waits", async () => {
    const world = await setup();
    await announceTheme(db, world.admin, EIGHTIES);
    const chosen = await chooseMovie(
      db,
      world.fake.client,
      world.admin,
      { tmdbId: COMEDY_10S },
      { now: NOW },
    );
    if (chosen.outcome !== "SELECTED") throw new Error("expected a selection");
    expect((await getCurrentScreening(db, world.admin))?.theme).toBeNull();

    await markScreeningWatched(db, world.admin, chosen.screening.id, {}, { now: NOW });
    expect(await getNextTheme(db, world.admin)).toEqual(EIGHTIES);
  });

  it("is cleared even if the feature was switched off before the evening was watched", async () => {
    const { world, screening } = await drawnUnderTheme();
    await setFeature(db, world.admin, "THEME", { enabled: false });
    await markScreeningWatched(db, world.admin, screening.id, {}, { now: NOW });
    await setFeature(db, world.admin, "THEME", { enabled: true });
    expect(await getNextTheme(db, world.admin)).toBeNull();
  });
});

describe("the theme and the group lock", () => {
  it("announcing waits for a draw in progress and then finds the screening", async () => {
    const world = await setup();
    const [{ id: movieId }] = await db.select({ id: movies.id }).from(movies).limit(1);

    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await lockGroup(tx, world.groupId);
        await createScreening(tx, { groupId: world.groupId, movieId });
      },
      () => announceTheme(db, world.admin, EIGHTIES),
    );

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("THEME_LOCKED");
    expect(await getNextTheme(db, world.admin)).toBeNull();
  });

  it("a draw waits for a theme being announced and then respects it", async () => {
    const world = await setup();
    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await lockGroup(tx, world.groupId);
        await tx
          .update(groupFeatures)
          .set({ config: { nextTheme: { decade: 2010 } } })
          .where(eq(groupFeatures.feature, "THEME"));
      },
      () => drawMovie(db, world.fake.client, world.admin, {}, { now: NOW, randomInt: ticketOf(0) }),
    );

    expect(outcome.ok).toBe(true);
    expect(
      outcome.ok && outcome.value.outcome === "SELECTED" && outcome.value.screening.title,
    ).toBe("The Grand Budapest Hotel");
  });
});

describe("drawing the genre of the evening", () => {
  const genreSetup = () => setup();

  it("announces a genre drawn at random, one ticket per genre, as the theme", async () => {
    const world = await genreSetup();
    // The fake catalogue has two genres, by id: Commedia (35) and Fantascienza (878).
    const first = await drawThemeGenre(db, world.fake.client, world.admin, {
      randomInt: ticketOf(0),
    });
    expect(first.genre).toEqual({ id: COMEDY, name: "Commedia" });
    expect(first.wheel.map((g) => g.name)).toEqual(["Commedia", "Fantascienza"]);
    expect(await getNextTheme(db, world.anna.actor)).toEqual(COMEDIES);

    const second = await drawThemeGenre(db, world.fake.client, world.admin, {
      randomInt: ticketOf(1),
    });
    expect(second.genre.id).toBe(SCIFI);
    expect(await getNextTheme(db, world.anna.actor)).toEqual({
      genres: [{ id: SCIFI, name: "Fantascienza" }],
    });

    const [entry] = (
      await db.select().from(auditLogs).where(eq(auditLogs.action, "theme.announced"))
    ).slice(-1);
    expect(entry.details).toMatchObject({ drawnGenre: "Fantascienza", excludedGenres: [] });
  });

  it("leaves out the genres of the last watched evenings", async () => {
    const world = await genreSetup();
    const [scifi] = await db.select().from(movies).where(eq(movies.tmdbId, SCIFI_80S));
    await createScreening(db, {
      groupId: world.groupId,
      movieId: scifi.id,
      status: "WATCHED",
      watchedAt: NOW,
    });
    for (const ticket of [0, 1, 2]) {
      const draw = await drawThemeGenre(db, world.fake.client, world.admin, {
        randomInt: ticketOf(ticket),
      });
      expect(draw.genre.name).toBe("Commedia");
      expect(draw.wheel.map((g) => g.name)).toEqual(["Commedia"]);
      expect(draw.excluded.map((g) => g.name)).toEqual(["Fantascienza"]);
    }
  });

  it("filters the movie draw by the genre that came out, and only that", async () => {
    const world = await genreSetup();
    await drawThemeGenre(db, world.fake.client, world.admin, { randomInt: ticketOf(0) });
    expect(await everyWinner(world, 3)).toEqual([
      "Ghostbusters",
      "The Grand Budapest Hotel",
      "Unreleased",
    ]);
  });

  it("needs the theme feature and an admin", async () => {
    const world = await setup();
    const draw = (actor = world.admin) => drawThemeGenre(db, world.fake.client, actor);
    expect(await codeOf(draw(world.anna.actor))).toBe("FORBIDDEN");
    await setFeature(db, world.admin, "THEME", { enabled: false });
    expect(await codeOf(draw())).toBe("FEATURE_DISABLED");
  });

  it("is refused while a screening is active, even if it starts during the draw", async () => {
    const world = await genreSetup();
    const [{ id: movieId }] = await db.select({ id: movies.id }).from(movies).limit(1);

    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await lockGroup(tx, world.groupId);
        await createScreening(tx, { groupId: world.groupId, movieId });
      },
      () => drawThemeGenre(db, world.fake.client, world.admin),
    );

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("THEME_LOCKED");
    expect(await getNextTheme(db, world.admin)).toBeNull();
  });
});
