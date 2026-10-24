import { and, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { screeningAttendance, screeningEvents } from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { getAttendance, setAttendance } from "@/services/attendance-service";
import { setFeature } from "@/services/feature-service";
import { removeMember } from "@/services/membership-service";
import {
  cancelScreening,
  markScreeningWatched,
  postponeScreening,
} from "@/services/screening-service";
import {
  addMemberProfile,
  createMovie,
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
const FIRST = new Date("2026-03-05T20:00:00Z");
const SECOND = new Date("2026-03-12T20:00:00Z");

async function setup({ attendanceOn = true } = {}) {
  const { groupId, admin } = await setupGroup(db);
  const anna = await addMemberProfile(db, groupId, "MEMBER", "Anna");
  const marco = await addMemberProfile(db, groupId, "MEMBER", "Marco");
  if (attendanceOn) {
    await setFeature(db, admin, "ATTENDANCE", { enabled: true });
  }
  const movie = await createMovie(db, "Dune");
  const screening = await createScreening(db, {
    groupId,
    movieId: movie.id,
    scheduledFor: FIRST,
  });
  return { groupId, admin, anna, marco, screening };
}

async function codeOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  return (error as DomainError).code;
}

const rowsOf = (screeningId: string) =>
  db.select().from(screeningAttendance).where(eq(screeningAttendance.screeningId, screeningId));

describe("setAttendance", () => {
  it("records the member's own answer and lets them change it", async () => {
    const { anna, screening } = await setup();
    await setAttendance(db, anna.actor, screening.id, "MAYBE");
    await setAttendance(db, anna.actor, screening.id, "YES");
    const rows = await rowsOf(screening.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ profileId: anna.profile.id, status: "YES" });
  });

  it("answers only for the actor, whoever else has answered", async () => {
    const { anna, marco, screening } = await setup();
    await setAttendance(db, anna.actor, screening.id, "YES");
    await setAttendance(db, marco.actor, screening.id, "NO");
    const rows = await rowsOf(screening.id);
    expect(rows.map((r) => [r.profileId, r.status]).sort()).toEqual(
      [
        [anna.profile.id, "YES"],
        [marco.profile.id, "NO"],
      ].sort(),
    );
  });

  it("is refused while the feature is off, and for people outside the group", async () => {
    const off = await setup({ attendanceOn: false });
    expect(await codeOf(setAttendance(db, off.anna.actor, off.screening.id, "YES"))).toBe(
      "FEATURE_DISABLED",
    );
    expect(await codeOf(getAttendance(db, off.anna.actor, [off.screening.id]))).toBe(
      "FEATURE_DISABLED",
    );
    await setFeature(db, off.admin, "ATTENDANCE", { enabled: true });
    const stranger = { groupId: off.groupId, profileId: crypto.randomUUID() };
    expect(await codeOf(setAttendance(db, stranger, off.screening.id, "YES"))).toBe("NOT_A_MEMBER");
    expect(await rowsOf(off.screening.id)).toHaveLength(0);
  });

  it("refuses an unknown screening and a cancelled one", async () => {
    const { admin, anna, screening } = await setup();
    expect(await codeOf(setAttendance(db, anna.actor, crypto.randomUUID(), "YES"))).toBe(
      "NOT_FOUND",
    );
    await cancelScreening(db, admin, screening.id, { reason: "Maltempo" }, { now: NOW });
    expect(await codeOf(setAttendance(db, anna.actor, screening.id, "YES"))).toBe(
      "INVALID_SCREENING_TRANSITION",
    );
  });

  it("after the screening records who came: yes or no, and each can correct their own", async () => {
    const { admin, anna, marco, screening } = await setup();
    await setAttendance(db, anna.actor, screening.id, "YES");
    await markScreeningWatched(db, admin, screening.id, {}, { now: NOW });

    expect(await codeOf(setAttendance(db, anna.actor, screening.id, "MAYBE"))).toBe(
      "VALIDATION_ERROR",
    );
    await setAttendance(db, marco.actor, screening.id, "YES");
    await setAttendance(db, anna.actor, screening.id, "NO");
    const rows = await rowsOf(screening.id);
    expect(rows.find((r) => r.profileId === anna.profile.id)?.status).toBe("NO");
    expect(rows.find((r) => r.profileId === marco.profile.id)?.status).toBe("YES");
  });
});

describe("getAttendance", () => {
  it("lists the answers by name with the viewer's own, and the missing ones to admins only", async () => {
    const { admin, anna, marco, screening } = await setup();
    await setAttendance(db, marco.actor, screening.id, "YES");
    await setAttendance(db, anna.actor, screening.id, "MAYBE");

    const forAnna = (await getAttendance(db, anna.actor, [screening.id])).get(screening.id);
    expect(forAnna?.responses.map((r) => [r.displayName, r.status])).toEqual([
      ["Anna", "MAYBE"],
      ["Marco", "YES"],
    ]);
    expect(forAnna?.mine).toBe("MAYBE");
    expect(forAnna?.pending).toEqual([]);

    const forAdmin = (await getAttendance(db, admin, [screening.id])).get(screening.id);
    expect(forAdmin?.mine).toBeNull();
    expect(forAdmin?.pending.map((p) => p.displayName)).toEqual(["Admin"]);
  });

  it("does not list the missing ones for a screening that is over", async () => {
    const { admin, anna, screening } = await setup();
    await setAttendance(db, anna.actor, screening.id, "YES");
    await markScreeningWatched(db, admin, screening.id, {}, { now: NOW });
    const result = (await getAttendance(db, admin, [screening.id])).get(screening.id);
    expect(result?.pending).toEqual([]);
    expect(result?.responses).toHaveLength(1);
  });
});

describe("postponing", () => {
  it("clears the answers and says how many in the event", async () => {
    const { admin, anna, marco, screening } = await setup();
    await setAttendance(db, anna.actor, screening.id, "YES");
    await setAttendance(db, marco.actor, screening.id, "NO");

    await postponeScreening(db, admin, screening.id, { scheduledFor: SECOND }, { now: NOW });
    expect(await rowsOf(screening.id)).toHaveLength(0);
    const events = await db
      .select()
      .from(screeningEvents)
      .where(
        and(
          eq(screeningEvents.screeningId, screening.id),
          eq(screeningEvents.eventType, "POSTPONED"),
        ),
      );
    expect((events[0].payload as { clearedAttendance: number }).clearedAttendance).toBe(2);

    // The new date takes new answers.
    await setAttendance(db, anna.actor, screening.id, "NO");
    expect(await rowsOf(screening.id)).toHaveLength(1);
  });

  it("clears them even when the feature has been switched off since", async () => {
    const { admin, anna, screening } = await setup();
    await setAttendance(db, anna.actor, screening.id, "YES");
    await setFeature(db, admin, "ATTENDANCE", { enabled: false });
    await postponeScreening(db, admin, screening.id, { scheduledFor: SECOND }, { now: NOW });
    expect(await rowsOf(screening.id)).toHaveLength(0);
  });

  it("makes an answer wait for a postponement in progress", async () => {
    const { admin, anna, marco, screening } = await setup();
    await setAttendance(db, anna.actor, screening.id, "YES");

    // Marco has no earlier answer: with nothing to conflict on, only the group lock makes his
    // answer wait.
    const result = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await postponeScreening(tx, admin, screening.id, { scheduledFor: SECOND }, { now: NOW });
      },
      () => setAttendance(db, marco.actor, screening.id, "NO"),
    );
    expect(result.ok).toBe(true);
    // Anna's answer was cleared by the postponement; Marco's waited and is for the new date.
    const rows = await rowsOf(screening.id);
    expect(rows.map((r) => [r.profileId, r.status])).toEqual([[marco.profile.id, "NO"]]);
  });
});

describe("removing a member", () => {
  it("clears their answer on the active screening and keeps those on watched ones", async () => {
    const { groupId, admin, anna, marco, screening } = await setup();
    const earlierMovie = await createMovie(db, "Arrival");
    const earlier = await createScreening(db, {
      groupId,
      movieId: earlierMovie.id,
      status: "WATCHED",
      watchedAt: new Date("2026-02-01T20:00:00Z"),
    });
    await setAttendance(db, anna.actor, earlier.id, "YES");
    await setAttendance(db, anna.actor, screening.id, "YES");
    await setAttendance(db, marco.actor, screening.id, "YES");

    await removeMember(db, admin, { membershipId: anna.membership.id });

    expect((await rowsOf(screening.id)).map((r) => r.profileId)).toEqual([marco.profile.id]);
    expect((await rowsOf(earlier.id)).map((r) => r.profileId)).toEqual([anna.profile.id]);
    expect(await codeOf(setAttendance(db, anna.actor, screening.id, "YES"))).toBe("NOT_A_MEMBER");
  });
});
