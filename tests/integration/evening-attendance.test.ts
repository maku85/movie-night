import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eveningAttendance, groupProviders, groupSettings, movies } from "@/lib/db/schema";
import { lockGroup } from "@/lib/db/transaction";
import { DomainError } from "@/lib/errors";
import {
  getAttendance,
  getEveningAttendance,
  setEveningAttendance,
} from "@/services/attendance-service";
import { setFeature } from "@/services/feature-service";
import { removeMember } from "@/services/membership-service";
import { announceScreeningDate, clearScreeningDate } from "@/services/screening-date-service";
import { chooseMovie, drawMovie } from "@/services/selection-service";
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
const HOUR = 60 * 60 * 1000;
const FRIDAY = new Date("2026-03-06T20:00:00Z");
const SATURDAY = new Date("2026-03-07T20:00:00Z");

async function setup({ attendanceOn = true } = {}) {
  const { groupId, admin } = await setupGroup(db);
  await db
    .insert(groupProviders)
    .values({ groupId, tmdbProviderId: NETFLIX, providerName: "Netflix" });
  const anna = await addMemberProfile(db, groupId, "MEMBER", "Anna");
  const marco = await addMemberProfile(db, groupId, "MEMBER", "Marco");
  if (attendanceOn) {
    await setFeature(db, admin, "ATTENDANCE", { enabled: true });
  }
  const tmdb = createFakeTmdb(
    [1, 2].map((id) => ({ summary: summary(id, `Film ${id}`), offers: [flatrate(NETFLIX)] })),
  );
  await addToWatchlist(db, tmdb.client, admin, 1, { now: NOW });
  return { groupId, admin, anna, marco, tmdb };
}

type World = Awaited<ReturnType<typeof setup>>;

async function codeOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  return (error as DomainError).code;
}

const announce = (world: World, scheduledFor: Date) =>
  announceScreeningDate(db, world.admin, { scheduledFor }, { now: NOW });
const answer = (actor: World["admin"], status: "YES" | "NO" | "MAYBE", now = NOW) =>
  setEveningAttendance(db, actor, status, { now });
const read = (actor: World["admin"], now = NOW) => getEveningAttendance(db, actor, { now });
const names = (attendance: Awaited<ReturnType<typeof read>>) =>
  attendance?.responses.map((r) => `${r.displayName}:${r.status}`);

async function draw(world: World, input: { scheduledFor?: Date } = {}) {
  const outcome = await drawMovie(db, world.tmdb.client, world.admin, input, { now: NOW });
  if (outcome.outcome !== "SELECTED") throw new Error("expected a selection");
  return outcome.screening;
}

describe("answering for an announced evening", () => {
  it("records each member's own answer; everyone reads them, admins also see who is missing", async () => {
    const world = await setup();
    await announce(world, FRIDAY);
    await answer(world.anna.actor, "YES");
    await answer(world.marco.actor, "MAYBE");
    await answer(world.marco.actor, "NO");

    const forAnna = await read(world.anna.actor);
    expect(forAnna).toMatchObject({ scheduledFor: FRIDAY, mine: "YES", pending: [] });
    expect(names(forAnna)).toEqual(["Anna:YES", "Marco:NO"]);
    const forAdmin = await read(world.admin);
    expect(forAdmin?.mine).toBeNull();
    expect(forAdmin?.pending.map((member) => member.displayName)).toEqual(["Admin"]);
  });

  it("needs an announced date that has not gone by", async () => {
    const world = await setup();
    expect(await codeOf(answer(world.anna.actor, "YES"))).toBe("NO_EVENING_DATE");
    expect(await read(world.anna.actor)).toBeNull();

    await announce(world, FRIDAY);
    await answer(world.anna.actor, "YES");
    const nextDay = new Date(FRIDAY.getTime() + 13 * HOUR);
    expect(await read(world.anna.actor, nextDay)).toBeNull();
    expect(await codeOf(answer(world.anna.actor, "NO", nextDay))).toBe("NO_EVENING_DATE");
  });

  it("is refused with the feature off, and once the screening exists", async () => {
    const off = await setup({ attendanceOn: false });
    await announce(off, FRIDAY);
    expect(await codeOf(answer(off.anna.actor, "YES"))).toBe("FEATURE_DISABLED");

    await resetDb(db);
    const world = await setup();
    await announce(world, FRIDAY);
    await draw(world);
    expect(await codeOf(answer(world.anna.actor, "YES"))).toBe("SCREENING_ACTIVE");
  });

  it("is cleared when the date changes or is withdrawn, kept when the same date is confirmed", async () => {
    const world = await setup();
    await announce(world, FRIDAY);
    await answer(world.anna.actor, "YES");
    await announce(world, FRIDAY);
    expect(names(await read(world.anna.actor))).toEqual(["Anna:YES"]);

    await announce(world, SATURDAY);
    expect(names(await read(world.anna.actor))).toEqual([]);
    // Deleted, not only hidden by the date filter.
    expect(await db.select().from(eveningAttendance)).toEqual([]);

    await answer(world.anna.actor, "NO");
    await clearScreeningDate(db, world.admin);
    expect(await db.select().from(eveningAttendance)).toEqual([]);
  });

  it("goes away with a member who is removed", async () => {
    const world = await setup();
    await announce(world, FRIDAY);
    await answer(world.anna.actor, "YES");
    await removeMember(db, world.admin, { membershipId: world.anna.membership.id });
    expect(names(await read(world.admin))).toEqual([]);
  });
});

describe("picking the movie of an announced evening", () => {
  it("moves the answers onto the screening, so nobody answers twice", async () => {
    const world = await setup();
    await announce(world, FRIDAY);
    await answer(world.anna.actor, "YES");
    await answer(world.marco.actor, "MAYBE");
    const screening = await draw(world);

    const moved = (await getAttendance(db, world.anna.actor, [screening.id])).get(screening.id);
    expect(moved?.mine).toBe("YES");
    expect(moved?.responses.map((r) => `${r.displayName}:${r.status}`)).toEqual([
      "Anna:YES",
      "Marco:MAYBE",
    ]);
    expect(await db.select().from(eveningAttendance)).toEqual([]);
  });

  it("moves them on a choice by hand too", async () => {
    const world = await setup();
    await announce(world, FRIDAY);
    await answer(world.anna.actor, "NO");
    const outcome = await chooseMovie(
      db,
      world.tmdb.client,
      world.admin,
      { tmdbId: 2 },
      { now: NOW },
    );
    if (outcome.outcome !== "SELECTED") throw new Error("expected a selection");
    const moved = await getAttendance(db, world.anna.actor, [outcome.screening.id]);
    expect(moved.get(outcome.screening.id)?.mine).toBe("NO");
  });

  it("drops them when the movie is picked for another date", async () => {
    const world = await setup();
    await announce(world, FRIDAY);
    await answer(world.anna.actor, "YES");
    const screening = await draw(world, { scheduledFor: SATURDAY });
    const attendance = await getAttendance(db, world.anna.actor, [screening.id]);
    expect(attendance.get(screening.id)?.responses).toEqual([]);
    expect(await db.select().from(eveningAttendance)).toEqual([]);
  });
});

describe("answering while the evening changes", () => {
  it("an answer waits for a screening being created and is then refused", async () => {
    const world = await setup();
    await announce(world, FRIDAY);
    const [{ id: movieId }] = await db.select({ id: movies.id }).from(movies).limit(1);
    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await lockGroup(tx, world.groupId);
        await createScreening(tx, { groupId: world.groupId, movieId, scheduledFor: FRIDAY });
      },
      () => answer(world.anna.actor, "YES"),
    );
    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("SCREENING_ACTIVE");
    expect(await db.select().from(eveningAttendance)).toEqual([]);
  });

  it("an answer waits for a date being changed and counts for the new one", async () => {
    const world = await setup();
    await announce(world, FRIDAY);
    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await lockGroup(tx, world.groupId);
        await tx
          .update(groupSettings)
          .set({ announcedScreeningAt: SATURDAY })
          .where(eq(groupSettings.groupId, world.groupId));
      },
      () => answer(world.anna.actor, "YES"),
    );
    expect(outcome.ok).toBe(true);
    const attendance = await read(world.anna.actor);
    expect(attendance?.scheduledFor).toEqual(SATURDAY);
    expect(attendance?.mine).toBe("YES");
  });

  it("a draw waits for an answer being written and moves it", async () => {
    const world = await setup();
    await announce(world, FRIDAY);
    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await lockGroup(tx, world.groupId);
        await tx.insert(eveningAttendance).values({
          groupId: world.groupId,
          profileId: world.anna.actor.profileId,
          scheduledFor: FRIDAY,
          status: "YES",
        });
      },
      () => draw(world),
    );
    if (!outcome.ok) throw outcome.error;
    const moved = await getAttendance(db, world.anna.actor, [outcome.value.id]);
    expect(moved.get(outcome.value.id)?.mine).toBe("YES");
  });
});
