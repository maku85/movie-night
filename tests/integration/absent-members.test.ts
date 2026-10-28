import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { groupProviders, screenings, selectionRuns } from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { setFeature } from "@/services/feature-service";
import { drawMember } from "@/services/member-draw-service";
import { drawMovie } from "@/services/selection-service";
import { announceTheme } from "@/services/theme-service";
import { addToWatchlist } from "@/services/watchlist-service";
import { createFakeTmdb, flatrate, NETFLIX, summary } from "./fake-tmdb";
import { addMemberProfile, resetDb, setupGroup } from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

const NOW = new Date("2026-03-01T10:00:00Z");
const BOTH = 1;
const ONLY_ANNA = 2;
const ONLY_MARCO = 3;
const COMEDY = 35;
const HORROR = 878;

const ticketOf = (ticket: number) => (max: number) => ticket % max;

async function setup() {
  const { groupId, admin } = await setupGroup(db);
  await db
    .insert(groupProviders)
    .values({ groupId, tmdbProviderId: NETFLIX, providerName: "Netflix" });
  const anna = await addMemberProfile(db, groupId, "MEMBER", "Anna");
  const marco = await addMemberProfile(db, groupId, "MEMBER", "Marco");
  const fake = createFakeTmdb(
    [
      [BOTH, "Both"],
      [ONLY_ANNA, "Only Anna"],
      [ONLY_MARCO, "Only Marco"],
    ].map(([id, title]) => ({
      summary: summary(id as number, title as string, [id === ONLY_MARCO ? HORROR : COMEDY]),
      offers: [flatrate(NETFLIX)],
      runtimeMinutes: 100,
    })),
  );
  const propose = (actor: typeof admin, id: number) =>
    addToWatchlist(db, fake.client, actor, id, { now: NOW });
  await propose(anna.actor, BOTH);
  await propose(marco.actor, BOTH);
  await propose(anna.actor, ONLY_ANNA);
  await propose(marco.actor, ONLY_MARCO);
  return { groupId, admin, anna, marco, fake };
}

async function everyWinner(
  world: Awaited<ReturnType<typeof setup>>,
  absentIds: string[],
  excludedGenreIds: number[] = [],
) {
  const winners = new Set<string>();
  for (let ticket = 0; ticket < 6; ticket++) {
    const outcome = await drawMovie(
      db,
      world.fake.client,
      world.admin,
      { absentIds, excludedGenreIds },
      { now: NOW, randomInt: ticketOf(ticket) },
    );
    if (outcome.outcome !== "SELECTED") throw new Error("expected a selection");
    winners.add(outcome.screening.title);
    await db.delete(screenings);
  }
  return [...winners].sort();
}

describe("drawMovie with absent members", () => {
  it("draws from everyone when nobody is away", async () => {
    const world = await setup();
    expect(await everyWinner(world, [])).toEqual(["Both", "Only Anna", "Only Marco"]);
  });

  it("leaves out the movies only the absent member proposed, keeps shared ones", async () => {
    const world = await setup();
    expect(await everyWinner(world, [world.anna.actor.profileId])).toEqual(["Both", "Only Marco"]);
  });

  it("skips with its own reason when nobody present proposed anything", async () => {
    const world = await setup();
    const outcome = await drawMovie(
      db,
      world.fake.client,
      world.admin,
      { absentIds: [world.anna.actor.profileId, world.marco.actor.profileId] },
      { now: NOW },
    );
    expect(outcome).toMatchObject({ outcome: "SKIPPED", reason: "NO_CANDIDATES_FOR_PRESENT" });
    expect(await db.select().from(screenings)).toHaveLength(0);
    const [run] = await db.select().from(selectionRuns);
    expect(run).toMatchObject({ status: "SKIPPED", reason: "NO_CANDIDATES_FOR_PRESENT" });
  });

  it("refuses absent members while a member is announced", async () => {
    const world = await setup();
    await setFeature(db, world.admin, "MEMBER_DRAW", { enabled: true });
    await drawMember(db, world.admin);
    const error = await drawMovie(
      db,
      world.fake.client,
      world.admin,
      { absentIds: [world.anna.actor.profileId] },
      { now: NOW },
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe("VALIDATION_ERROR");
  });
});

describe("drawMovie with excluded genres", () => {
  it("leaves out the movies with an excluded genre", async () => {
    const world = await setup();
    expect(await everyWinner(world, [], [HORROR])).toEqual(["Both", "Only Anna"]);
  });

  it("combines with absent members", async () => {
    const world = await setup();
    expect(await everyWinner(world, [world.anna.actor.profileId], [COMEDY])).toEqual([
      "Only Marco",
    ]);
  });

  it("skips with its own reason when every movie has an excluded genre", async () => {
    const world = await setup();
    const outcome = await drawMovie(
      db,
      world.fake.client,
      world.admin,
      { excludedGenreIds: [COMEDY, HORROR] },
      { now: NOW },
    );
    expect(outcome).toMatchObject({ outcome: "SKIPPED", reason: "NO_CANDIDATES_FOR_GENRES" });
    expect(await db.select().from(screenings)).toHaveLength(0);
    const [run] = await db.select().from(selectionRuns);
    expect(run).toMatchObject({ status: "SKIPPED", reason: "NO_CANDIDATES_FOR_GENRES" });
  });

  it("skips with its own reason when no movie fits the maximum runtime", async () => {
    const world = await setup();
    const outcome = await drawMovie(
      db,
      world.fake.client,
      world.admin,
      { maxRuntime: 90 },
      { now: NOW },
    );
    // Every movie runs 100 minutes.
    expect(outcome).toMatchObject({ outcome: "SKIPPED", reason: "NO_CANDIDATES_FOR_RUNTIME" });
    expect(await db.select().from(screenings)).toHaveLength(0);
  });

  it("refuses excluded genres while a theme is announced", async () => {
    const world = await setup();
    await setFeature(db, world.admin, "THEME", { enabled: true });
    await announceTheme(db, world.admin, { genres: [{ id: COMEDY, name: "Commedia" }] });
    const error = await drawMovie(
      db,
      world.fake.client,
      world.admin,
      { excludedGenreIds: [HORROR] },
      { now: NOW },
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe("VALIDATION_ERROR");
  });
});
