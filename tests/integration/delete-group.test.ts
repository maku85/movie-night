import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  groupProviders,
  groups,
  memberships,
  movieAvailabilityCache,
  movies,
  profiles,
  screeningEvents,
  screenings,
  watchlistEntries,
} from "@/lib/db/schema";
import { lockGroup } from "@/lib/db/transaction";
import { DomainError } from "@/lib/errors";
import { resolveMembership } from "@/services/access-service";
import { setAttendance } from "@/services/attendance-service";
import { setFeature } from "@/services/feature-service";
import { createGroup, deleteGroup, getGroupDeletionSummary } from "@/services/group-service";
import { createInvitation } from "@/services/invitation-service";
import { leaveGroup } from "@/services/membership-service";
import { setRating } from "@/services/ratings-service";
import { cancelScreening, markScreeningWatched } from "@/services/screening-service";
import { chooseMovie, drawMovie } from "@/services/selection-service";
import { addToWatchlist } from "@/services/watchlist-service";
import { createFakeTmdb, flatrate, NETFLIX, summary } from "./fake-tmdb";
import {
  addMember,
  createProfile,
  createGroup as insertGroup,
  raceAgainstOpenTransaction,
  resetDb,
} from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

const NOW = new Date("2026-03-01T10:00:00Z");
const PLAYED = new Date("2026-03-05T20:00:00Z");
const NEXT = new Date("2026-03-12T20:00:00Z");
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
 * Group "Alpha" with everything a group can have (members, an invitation, proposals, a watched
 * screening with answers and a vote, an active one, features, audit) and group "Beta" next to it,
 * with one person in both.
 */
async function world() {
  const alpha = await insertGroup(db, "Alpha");
  const beta = await insertGroup(db, "Beta");
  for (const group of [alpha, beta]) {
    await db
      .insert(groupProviders)
      .values({ groupId: group.id, tmdbProviderId: NETFLIX, providerName: "Netflix" });
  }
  const person = async (groupId: string, role: "ADMIN" | "MEMBER", name: string) => {
    const profile = await createProfile(db, name);
    await addMember(db, groupId, profile.id, role);
    return { profileId: profile.id, groupId };
  };
  const admin = await person(alpha.id, "ADMIN", "Admin");
  const coAdmin = await person(alpha.id, "ADMIN", "Co-admin");
  const member = await person(alpha.id, "MEMBER", "Member");
  const shared = await person(alpha.id, "MEMBER", "Shared");
  const sharedInBeta = { groupId: beta.id, profileId: shared.profileId };
  await addMember(db, beta.id, shared.profileId);
  const adminBeta = await person(beta.id, "ADMIN", "Admin Beta");

  const tmdb = createFakeTmdb(
    [1, 2, 3].map((id) => ({
      summary: summary(id, `Film ${id}`),
      offers: [flatrate(NETFLIX)],
    })),
  );
  for (const who of [admin, adminBeta]) {
    for (const feature of ["ATTENDANCE", "RATINGS", "STATS"] as const) {
      await setFeature(db, who, feature, { enabled: true });
    }
  }
  await createInvitation(db, admin, {}, { now: NOW });
  await addToWatchlist(db, tmdb.client, member, 2, { now: NOW });
  await addToWatchlist(db, tmdb.client, shared, 3, { now: NOW });
  await addToWatchlist(db, tmdb.client, sharedInBeta, 3, { now: NOW });

  const watched = await chooseMovie(
    db,
    tmdb.client,
    admin,
    { tmdbId: 1, scheduledFor: PLAYED },
    { now: NOW },
  );
  if (watched.outcome !== "SELECTED") throw new Error("expected a selection");
  await markScreeningWatched(db, admin, watched.screening.id, {}, { now: PLAYED });
  await setAttendance(db, member, watched.screening.id, "YES");
  await setRating(db, member, watched.screening.id, { score: 4, comment: "Bello" });
  const drawn = await drawMovie(
    db,
    tmdb.client,
    admin,
    { scheduledFor: NEXT },
    { now: NOW, randomInt: ticketOf(0) },
  );
  if (drawn.outcome !== "SELECTED") throw new Error("expected a selection");
  await setAttendance(db, member, drawn.screening.id, "MAYBE");

  return {
    alpha,
    beta,
    admin,
    coAdmin,
    member,
    shared,
    sharedInBeta,
    adminBeta,
    tmdb,
    watched,
    drawn,
  };
}

const countWhere = async (table: string, column: string, value: string) => {
  const result = await db.execute(
    sql`SELECT count(*)::int AS n FROM ${sql.identifier(table)} WHERE ${sql.identifier(column)} = ${value}`,
  );
  return Number(result.rows[0]?.n);
};

describe("deleteGroup", () => {
  it("leaves no row of the group in any table, whatever tables there are", async () => {
    const w = await world();
    const screeningIds = [w.watched.screening.id, w.drawn.screening.id];
    const tables = (
      await db.execute(sql`
        SELECT table_name FROM information_schema.columns
        WHERE table_schema = 'public' AND column_name = 'group_id' ORDER BY 1
      `)
    ).rows.map((row) => String(row.table_name));
    // A guard against a test that checks nothing: the tables that matter are in the list.
    expect(tables).toEqual(
      expect.arrayContaining([
        "memberships",
        "invitations",
        "screenings",
        "watchlist_entries",
        "audit_logs",
        "group_settings",
      ]),
    );
    // The group really has rows to lose, in many tables.
    let rowsBefore = 0;
    for (const table of tables) {
      rowsBefore += await countWhere(table, "group_id", w.alpha.id);
    }
    expect(rowsBefore).toBeGreaterThan(20);

    await deleteGroup(db, w.admin, { confirmName: "Alpha" });

    for (const table of tables) {
      expect(await countWhere(table, "group_id", w.alpha.id), table).toBe(0);
    }
    expect(await db.select().from(groups).where(eq(groups.id, w.alpha.id))).toEqual([]);
    for (const id of screeningIds) {
      expect(await countWhere("screening_events", "screening_id", id)).toBe(0);
      expect(await countWhere("screening_attendance", "screening_id", id)).toBe(0);
      expect(await countWhere("screening_ratings", "screening_id", id)).toBe(0);
    }
  });

  it("every foreign key to groups cascades, and every table with a group_id has one", async () => {
    const references = (
      await db.execute(sql`
        SELECT c.conrelid::regclass::text AS table_name, c.confdeltype AS on_delete
        FROM pg_constraint c WHERE c.contype = 'f' AND c.confrelid = 'groups'::regclass
      `)
    ).rows;
    expect(references.length).toBeGreaterThan(8);
    expect(references.filter((row) => row.on_delete !== "c").map((row) => row.table_name)).toEqual(
      [],
    );

    const withGroupId = (
      await db.execute(sql`
        SELECT table_name FROM information_schema.columns
        WHERE table_schema = 'public' AND column_name = 'group_id'
      `)
    ).rows.map((row) => String(row.table_name));
    const referencing = new Set(references.map((row) => String(row.table_name)));
    expect(withGroupId.filter((table) => !referencing.has(table))).toEqual([]);
  });

  it("keeps profiles, movies and the availability cache, and the other groups untouched", async () => {
    const w = await world();
    const profilesBefore = (await db.select().from(profiles)).length;
    const moviesBefore = (await db.select().from(movies)).length;
    const cacheBefore = (await db.select().from(movieAvailabilityCache)).length;
    expect(cacheBefore).toBeGreaterThan(0);

    await deleteGroup(db, w.admin, { confirmName: "Alpha" });

    expect((await db.select().from(profiles)).length).toBe(profilesBefore);
    expect((await db.select().from(movies)).length).toBe(moviesBefore);
    expect((await db.select().from(movieAvailabilityCache)).length).toBe(cacheBefore);
    // Beta, and the person who is in both groups.
    expect(await resolveMembership(db, w.shared.profileId, "beta")).toMatchObject({
      role: "MEMBER",
    });
    expect(await resolveMembership(db, w.shared.profileId, "alpha")).toBeNull();
    expect(
      (await db.select().from(watchlistEntries).where(eq(watchlistEntries.groupId, w.beta.id)))
        .length,
    ).toBe(1);
    expect(
      (await db.select().from(memberships).where(eq(memberships.groupId, w.beta.id))).length,
    ).toBe(2);
  });

  it("is for administrators only, and the name has to match", async () => {
    const w = await world();
    expect(await codeOf(deleteGroup(db, w.member, { confirmName: "Alpha" }))).toBe("FORBIDDEN");
    expect(await codeOf(deleteGroup(db, w.admin, { confirmName: "alpha" }))).toBe(
      "VALIDATION_ERROR",
    );
    expect(await codeOf(deleteGroup(db, w.admin, { confirmName: "" }))).toBe("VALIDATION_ERROR");
    expect(await codeOf(deleteGroup(db, w.admin, { confirmName: "Beta" }))).toBe(
      "VALIDATION_ERROR",
    );
    // An admin of another group cannot reach this one.
    expect(
      await codeOf(
        deleteGroup(db, { ...w.adminBeta, groupId: w.alpha.id }, { confirmName: "Alpha" }),
      ),
    ).toBe("NOT_A_MEMBER");
    expect(await db.select().from(groups).where(eq(groups.id, w.alpha.id))).toHaveLength(1);

    await deleteGroup(db, w.admin, { confirmName: "  Alpha  " });
    expect(await db.select().from(groups).where(eq(groups.id, w.alpha.id))).toEqual([]);
  });

  it("two administrators deleting together: one succeeds, the other finds no group", async () => {
    const w = await world();
    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await lockGroup(tx, w.alpha.id);
        await tx.delete(groups).where(eq(groups.id, w.alpha.id));
      },
      () => deleteGroup(db, w.coAdmin, { confirmName: "Alpha" }),
    );
    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("NOT_FOUND");
  });

  it("leaves no trace, and the same name gets a new address, not the old one (option B)", async () => {
    const w = await world();
    await deleteGroup(db, w.admin, { confirmName: "Alpha" });
    const tables = (
      await db.execute(
        sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`,
      )
    ).rows.map((row) => String(row.table_name));
    expect(tables.filter((name) => name.includes("deletion"))).toEqual([]);

    // Whoever administers another group can make it; the Alpha admins no longer administer any.
    const again = await createGroup(db, { profileId: w.adminBeta.profileId }, { name: "Alpha" });
    expect(again.slug).not.toBe("alpha");
    // An old link does not reach the new group, whoever follows it.
    expect(await resolveMembership(db, w.member.profileId, "alpha")).toBeNull();
    expect(await resolveMembership(db, w.member.profileId, again.slug)).toBeNull();
  });
});

describe("a deleted group in the middle of other operations (MG-17)", () => {
  it.each([
    [
      "an answer",
      (w: Awaited<ReturnType<typeof world>>) =>
        setAttendance(db, w.member, w.drawn.screening.id, "YES"),
    ],
    ["leaving", (w: Awaited<ReturnType<typeof world>>) => leaveGroup(db, w.member)],
  ] as [string, (w: Awaited<ReturnType<typeof world>>) => Promise<unknown>][])(
    "%s that waited for the lock ends in NOT_FOUND, not in a foreign key error",
    async (_name, act) => {
      const w = await world();
      const outcome = await raceAgainstOpenTransaction(
        db,
        async (tx) => {
          await lockGroup(tx, w.alpha.id);
          await tx.delete(groups).where(eq(groups.id, w.alpha.id));
        },
        () => act(w),
      );
      expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("NOT_FOUND");
    },
  );

  it("a draw that waited for the lock ends in NOT_FOUND too", async () => {
    const w = await world();
    // The screening that is in the way is closed first, so that a new draw is allowed.
    await cancelScreening(db, w.admin, w.drawn.screening.id, { reason: "Prova" }, { now: NOW });
    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await lockGroup(tx, w.alpha.id);
        await tx.delete(groups).where(eq(groups.id, w.alpha.id));
      },
      () =>
        drawMovie(
          db,
          w.tmdb.client,
          w.admin,
          { scheduledFor: NEXT },
          { now: NOW, randomInt: ticketOf(1) },
        ),
    );
    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("NOT_FOUND");
  });

  it("lockGroup itself fails on a group that does not exist", async () => {
    const alpha = await insertGroup(db, "Alpha");
    await db.delete(groups).where(eq(groups.id, alpha.id));
    await expect(db.transaction((tx) => lockGroup(tx, alpha.id))).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("getGroupDeletionSummary", () => {
  it("counts what would be lost, for admins only", async () => {
    const w = await world();
    expect(await getGroupDeletionSummary(db, w.admin)).toEqual({
      name: "Alpha",
      members: 4,
      screenings: 2,
      ratings: 1,
      proposals: 2,
    });
    expect(await codeOf(getGroupDeletionSummary(db, w.member))).toBe("FORBIDDEN");
    // Events of the group's screenings are part of what goes.
    expect((await db.select().from(screeningEvents)).length).toBeGreaterThan(0);
    expect((await db.select().from(screenings)).length).toBe(2);
  });
});
