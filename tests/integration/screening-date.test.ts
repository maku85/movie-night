import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auditLogs, groupProviders, groupSettings, movies, screenings } from "@/lib/db/schema";
import { lockGroup } from "@/lib/db/transaction";
import { DomainError } from "@/lib/errors";
import {
  announceScreeningDate,
  clearScreeningDate,
  getAnnouncedScreeningDate,
} from "@/services/screening-date-service";
import { cancelScreening } from "@/services/screening-service";
import { chooseMovie, drawMovie } from "@/services/selection-service";
import { updateSettings } from "@/services/settings-service";
import { addToWatchlist } from "@/services/watchlist-service";
import { createFakeTmdb, flatrate, NETFLIX, summary } from "./fake-tmdb";
import {
  addMemberProfile,
  createGroup,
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
// Thursday 5 March 2026, 21:00 in Rome.
const EVENING = new Date("2026-03-05T20:00:00Z");
const OTHER_EVENING = new Date("2026-03-06T20:00:00Z");

async function setup() {
  const { groupId, admin } = await setupGroup(db);
  await db
    .insert(groupProviders)
    .values({ groupId, tmdbProviderId: NETFLIX, providerName: "Netflix" });
  const anna = await addMemberProfile(db, groupId, "MEMBER", "Anna");
  const tmdb = createFakeTmdb(
    [1, 2].map((id) => ({ summary: summary(id, `Film ${id}`), offers: [flatrate(NETFLIX)] })),
  );
  await addToWatchlist(db, tmdb.client, admin, 1, { now: NOW });
  return { groupId, admin, anna, tmdb };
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

const stored = async (groupId: string) =>
  (await db.select().from(groupSettings).where(eq(groupSettings.groupId, groupId)))[0]
    .announcedScreeningAt;

async function draw(world: World, input: { scheduledFor?: Date } = {}, now = NOW) {
  const outcome = await drawMovie(db, world.tmdb.client, world.admin, input, { now });
  if (outcome.outcome !== "SELECTED") throw new Error("expected a selection");
  return outcome.screening;
}

describe("announcing the date of the next evening", () => {
  it("is for admins; every member reads it", async () => {
    const world = await setup();
    expect(
      await codeOf(
        announceScreeningDate(db, world.anna.actor, { scheduledFor: EVENING }, { now: NOW }),
      ),
    ).toBe("FORBIDDEN");
    await announceScreeningDate(db, world.admin, { scheduledFor: EVENING }, { now: NOW });
    expect(await getAnnouncedScreeningDate(db, world.anna.actor, { now: NOW })).toEqual(EVENING);
    const [audit] = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, "screening_date.announced"));
    expect(audit.details).toEqual({ scheduledFor: EVENING.toISOString() });
  });

  it("refuses a date in the past or more than 400 days ahead", async () => {
    const world = await setup();
    for (const scheduledFor of [
      new Date(NOW.getTime() - HOUR),
      new Date(NOW.getTime() + 401 * 24 * HOUR),
    ]) {
      expect(
        await codeOf(announceScreeningDate(db, world.admin, { scheduledFor }, { now: NOW })),
      ).toBe("VALIDATION_ERROR");
    }
    expect(await stored(world.groupId)).toBeNull();
  });

  it("is refused while a screening is active: that date changes by postponing", async () => {
    const world = await setup();
    await draw(world);
    expect(
      await codeOf(announceScreeningDate(db, world.admin, { scheduledFor: EVENING }, { now: NOW })),
    ).toBe("SCREENING_ACTIVE");
  });

  it("is withdrawn by the admin, with one audit entry only when there was one", async () => {
    const world = await setup();
    await clearScreeningDate(db, world.admin);
    await announceScreeningDate(db, world.admin, { scheduledFor: EVENING }, { now: NOW });
    expect(await codeOf(clearScreeningDate(db, world.anna.actor))).toBe("FORBIDDEN");
    await clearScreeningDate(db, world.admin);
    expect(await getAnnouncedScreeningDate(db, world.anna.actor, { now: NOW })).toBeNull();
    const cleared = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, "screening_date.cleared"));
    expect(cleared).toHaveLength(1);
  });

  it("stays the next evening through its night, then is no longer shown", async () => {
    const world = await setup();
    await announceScreeningDate(db, world.admin, { scheduledFor: EVENING }, { now: NOW });
    const read = (now: Date) => getAnnouncedScreeningDate(db, world.anna.actor, { now });
    expect(await read(new Date(EVENING.getTime() + 11 * HOUR))).toEqual(EVENING);
    expect(await read(new Date(EVENING.getTime() + 13 * HOUR))).toBeNull();
  });

  it("is not seen by another group", async () => {
    const world = await setup();
    const group = await createGroup(db, "Altro");
    const other = (await addMemberProfile(db, group.id, "ADMIN", "Bruno")).actor;
    await announceScreeningDate(db, world.admin, { scheduledFor: EVENING }, { now: NOW });
    expect(await getAnnouncedScreeningDate(db, other, { now: NOW })).toBeNull();
    await clearScreeningDate(db, other);
    expect(await stored(world.groupId)).toEqual(EVENING);
  });
});

describe("the movie of an announced evening", () => {
  it("is drawn for the announced date, which is then used up", async () => {
    const world = await setup();
    await updateSettings(db, world.admin, { screeningDayOfWeek: 6, screeningTime: "21:00" });
    await announceScreeningDate(db, world.admin, { scheduledFor: EVENING }, { now: NOW });
    const screening = await draw(world);
    expect(screening.scheduledFor).toEqual(EVENING);
    expect(await stored(world.groupId)).toBeNull();
    // Cancelled, the next evening has no announcement left: the usual slot applies again.
    await cancelScreening(db, world.admin, screening.id, { reason: "Prova" }, { now: NOW });
    expect((await draw(world)).scheduledFor).not.toEqual(EVENING);
  });

  it("is chosen by hand for the announced date", async () => {
    const world = await setup();
    await announceScreeningDate(db, world.admin, { scheduledFor: EVENING }, { now: NOW });
    const outcome = await chooseMovie(
      db,
      world.tmdb.client,
      world.admin,
      { tmdbId: 2 },
      { now: NOW },
    );
    if (outcome.outcome !== "SELECTED") throw new Error("expected a selection");
    expect(outcome.screening.scheduledFor).toEqual(EVENING);
    expect(await stored(world.groupId)).toBeNull();
  });

  it("takes a date the admin gives instead, and the announcement is still used up", async () => {
    const world = await setup();
    await announceScreeningDate(db, world.admin, { scheduledFor: EVENING }, { now: NOW });
    expect((await draw(world, { scheduledFor: OTHER_EVENING })).scheduledFor).toEqual(
      OTHER_EVENING,
    );
    expect(await stored(world.groupId)).toBeNull();
  });

  it("still gets the announced date when drawn late on the evening itself", async () => {
    const world = await setup();
    await announceScreeningDate(db, world.admin, { scheduledFor: EVENING }, { now: NOW });
    const late = new Date(EVENING.getTime() + HOUR);
    expect((await draw(world, {}, late)).scheduledFor).toEqual(EVENING);
  });

  it("ignores an announcement whose night is over", async () => {
    const world = await setup();
    await announceScreeningDate(db, world.admin, { scheduledFor: EVENING }, { now: NOW });
    const nextDay = new Date(EVENING.getTime() + 14 * HOUR);
    expect((await draw(world, {}, nextDay)).scheduledFor).toBeNull();
  });
});

describe("announcing a date and picking a movie at the same time", () => {
  it("an announcement waits for a screening being created and is then refused", async () => {
    const world = await setup();
    const [{ id: movieId }] = await db.select({ id: movies.id }).from(movies).limit(1);
    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await lockGroup(tx, world.groupId);
        await createScreening(tx, { groupId: world.groupId, movieId });
      },
      () => announceScreeningDate(db, world.admin, { scheduledFor: EVENING }, { now: NOW }),
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("SCREENING_ACTIVE");
    expect(await stored(world.groupId)).toBeNull();
  });

  it("a draw waits for a date being announced and then uses it", async () => {
    const world = await setup();
    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await lockGroup(tx, world.groupId);
        await tx
          .update(groupSettings)
          .set({ announcedScreeningAt: EVENING })
          .where(eq(groupSettings.groupId, world.groupId));
      },
      () => draw(world),
    );
    expect(outcome.ok).toBe(true);
    expect(outcome.ok ? outcome.value.scheduledFor : null).toEqual(EVENING);
    expect(await db.select().from(screenings)).toHaveLength(1);
    expect(await stored(world.groupId)).toBeNull();
  });
});
