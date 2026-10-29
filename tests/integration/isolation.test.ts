// Two groups in one database (MG-11): an actor of group A who names an id of group B gets
// NOT_FOUND and changes nothing. Every service that takes an id from the outside has a case here.
import { and, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  groupFeatures,
  groupProviders,
  invitations,
  memberships,
  screeningAttendance,
  screeningEvents,
  screeningRatings,
  screenings,
  watchlistEntries,
} from "@/lib/db/schema";
import { lockGroup } from "@/lib/db/transaction";
import { DomainError } from "@/lib/errors";
import {
  getAttendance,
  getEveningAttendance,
  setAttendance,
  setEveningAttendance,
} from "@/services/attendance-service";
import { listAuditLog } from "@/services/audit-service";
import { setFeature } from "@/services/feature-service";
import {
  createInvitation,
  createRecoveryInvitation,
  revokeInvitation,
} from "@/services/invitation-service";
import { changeMemberRole, listMembers, removeMember } from "@/services/membership-service";
import { getRatings, setRating } from "@/services/ratings-service";
import {
  announceScreeningDate,
  clearScreeningDate,
  getAnnouncedScreeningDate,
} from "@/services/screening-date-service";
import { getScreeningSummary, loadEventPayloads } from "@/services/screening-queries";
import {
  cancelScreening,
  getCurrentScreening,
  listScreeningHistory,
  loadSnapshots,
  markScreeningWatched,
  postponeScreening,
} from "@/services/screening-service";
import { chooseMovie, drawMovie, listSelectionHistory } from "@/services/selection-service";
import { getSettings, updateSettings } from "@/services/settings-service";
import { getGroupStats } from "@/services/stats-service";
import { loadScreeningThemes } from "@/services/theme-service";
import {
  addToWatchlist,
  getMemberWatchlist,
  getSharedPool,
  removeFromWatchlist,
} from "@/services/watchlist-service";
import { createFakeTmdb, flatrate, NETFLIX, summary } from "./fake-tmdb";
import { addMember, createGroup, createProfile, resetDb } from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

const NOW = new Date("2026-03-01T10:00:00Z");
const PLAYED = new Date("2026-03-05T20:00:00Z");
const NEXT = new Date("2026-03-12T20:00:00Z");
const LATER = new Date("2026-03-19T20:00:00Z");

const WATCHED_IN_B = 1;
const ACTIVE_IN_B = 2;
const ONLY_IN_A = 3;
const SHARED = 4;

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
 * Group A: an admin, a member and `shared` (also in B). Group B: an admin, `shared` and a member.
 * B has one watched screening (with attendance and a vote), one active, and an open invitation.
 */
async function setup() {
  const groupA = await createGroup(db, "Alpha");
  const groupB = await createGroup(db, "Beta");
  for (const group of [groupA, groupB]) {
    await db
      .insert(groupProviders)
      .values({ groupId: group.id, tmdbProviderId: NETFLIX, providerName: "Netflix" });
  }

  const person = async (group: { id: string }, role: "ADMIN" | "MEMBER", name: string) => {
    const profile = await createProfile(db, name);
    const membership = await addMember(db, group.id, profile.id, role);
    return { profile, membership, actor: { groupId: group.id, profileId: profile.id } };
  };
  const adminA = await person(groupA, "ADMIN", "Admin A");
  const memberA = await person(groupA, "MEMBER", "Member A");
  const adminB = await person(groupB, "ADMIN", "Admin B");
  const memberB = await person(groupB, "MEMBER", "Member B");
  const sharedProfile = await createProfile(db, "Shared");
  const sharedInA = {
    membership: await addMember(db, groupA.id, sharedProfile.id),
    actor: { groupId: groupA.id, profileId: sharedProfile.id },
  };
  const sharedInB = {
    membership: await addMember(db, groupB.id, sharedProfile.id),
    actor: { groupId: groupB.id, profileId: sharedProfile.id },
  };

  for (const admin of [adminA.actor, adminB.actor]) {
    for (const feature of ["ATTENDANCE", "RATINGS", "STATS", "THEME"] as const) {
      await setFeature(db, admin, feature, { enabled: true });
    }
  }

  const tmdb = createFakeTmdb(
    [WATCHED_IN_B, ACTIVE_IN_B, ONLY_IN_A, SHARED].map((id) => ({
      summary: summary(id, `Film ${id}`),
      offers: [flatrate(NETFLIX)],
    })),
  );
  const client = tmdb.client;

  // Group B: a film watched with attendance and a vote, then a draw that leaves one active.
  const watched = await chooseMovie(
    db,
    client,
    adminB.actor,
    { tmdbId: WATCHED_IN_B, scheduledFor: PLAYED },
    { now: NOW },
  );
  if (watched.outcome !== "SELECTED") throw new Error("expected a selection");
  await markScreeningWatched(db, adminB.actor, watched.screening.id, {}, { now: PLAYED });
  await setAttendance(db, memberB.actor, watched.screening.id, "YES");
  await setRating(db, memberB.actor, watched.screening.id, { score: 4, comment: "Bello" });

  await addToWatchlist(db, client, memberB.actor, ACTIVE_IN_B, { now: NOW });
  await addToWatchlist(db, client, sharedInB.actor, SHARED, { now: NOW });
  const drawn = await drawMovie(
    db,
    client,
    adminB.actor,
    { scheduledFor: NEXT },
    { now: NOW, randomInt: ticketOf(0) },
  );
  if (drawn.outcome !== "SELECTED") throw new Error("expected a selection");
  await setAttendance(db, memberB.actor, drawn.screening.id, "MAYBE");
  const invitationB = await createInvitation(db, adminB.actor, {}, { now: NOW });

  // Group A proposes its own film and one B proposes too.
  await addToWatchlist(db, client, memberA.actor, ONLY_IN_A, { now: NOW });
  await addToWatchlist(db, client, sharedInA.actor, SHARED, { now: NOW });

  return {
    groupA,
    groupB,
    adminA,
    memberA,
    adminB,
    memberB,
    sharedInA,
    sharedInB,
    client,
    watchedInB: watched.screening,
    activeInB: drawn.screening,
    invitationB,
  };
}

const rowOf = async (id: string) =>
  (await db.select().from(screenings).where(eq(screenings.id, id)))[0];
const eventsOf = (id: string) =>
  db.select().from(screeningEvents).where(eq(screeningEvents.screeningId, id));

describe("screening transitions", () => {
  it("postpone, watch and cancel refuse a screening of another group and change nothing", async () => {
    const w = await setup();
    const before = await rowOf(w.activeInB.id);
    const eventsBefore = (await eventsOf(w.activeInB.id)).length;

    expect(
      await codeOf(
        postponeScreening(
          db,
          w.adminA.actor,
          w.activeInB.id,
          { scheduledFor: LATER },
          { now: NOW },
        ),
      ),
    ).toBe("NOT_FOUND");
    expect(
      await codeOf(markScreeningWatched(db, w.adminA.actor, w.activeInB.id, {}, { now: NOW })),
    ).toBe("NOT_FOUND");
    expect(
      await codeOf(
        cancelScreening(db, w.adminA.actor, w.activeInB.id, { reason: "No" }, { now: NOW }),
      ),
    ).toBe("NOT_FOUND");

    expect(await rowOf(w.activeInB.id)).toEqual(before);
    expect((await eventsOf(w.activeInB.id)).length).toBe(eventsBefore);
  });

  it("getScreeningSummary only reads the screenings of the group it is given", async () => {
    const w = await setup();
    expect((await getScreeningSummary(db, w.groupB.id, w.activeInB.id)).id).toBe(w.activeInB.id);
    expect(await codeOf(getScreeningSummary(db, w.groupA.id, w.activeInB.id))).toBe("NOT_FOUND");
  });
});

describe("attendance and votes", () => {
  it("setAttendance refuses a screening of another group", async () => {
    const w = await setup();
    expect(await codeOf(setAttendance(db, w.memberA.actor, w.activeInB.id, "YES"))).toBe(
      "NOT_FOUND",
    );
    const rows = await db
      .select()
      .from(screeningAttendance)
      .where(eq(screeningAttendance.profileId, w.memberA.actor.profileId));
    expect(rows).toEqual([]);
  });

  it("getAttendance shows nothing of another group's screenings", async () => {
    const w = await setup();
    const result = await getAttendance(db, w.adminA.actor, [w.activeInB.id, w.watchedInB.id]);
    for (const entry of result.values()) {
      expect(entry.responses).toEqual([]);
      expect(entry.pending).toEqual([]);
      expect(entry.mine).toBeNull();
    }
    // The owner still sees them.
    const own = await getAttendance(db, w.adminB.actor, [w.activeInB.id]);
    expect(own.get(w.activeInB.id)?.responses).toHaveLength(1);
  });

  it("setRating refuses a screening of another group", async () => {
    const w = await setup();
    await setAttendance(db, w.sharedInB.actor, w.watchedInB.id, "YES");
    // The same person is in both groups: being at B's evening gives no right to vote from A.
    expect(
      await codeOf(setRating(db, w.sharedInA.actor, w.watchedInB.id, { score: 1, comment: null })),
    ).toBe("NOT_FOUND");
    const votes = await db
      .select()
      .from(screeningRatings)
      .where(eq(screeningRatings.screeningId, w.watchedInB.id));
    expect(votes).toHaveLength(1);
  });

  it("getRatings shows nothing of another group's screenings", async () => {
    const w = await setup();
    const result = await getRatings(db, w.adminA.actor, [w.watchedInB.id]);
    expect(result.get(w.watchedInB.id)?.entries).toEqual([]);
    expect(result.get(w.watchedInB.id)?.average).toBeNull();
  });
});

describe("invitations and members", () => {
  it("revokeInvitation refuses an invitation of another group", async () => {
    const w = await setup();
    expect(await codeOf(revokeInvitation(db, w.adminA.actor, w.invitationB.id, { now: NOW }))).toBe(
      "NOT_FOUND",
    );
    const [row] = await db.select().from(invitations).where(eq(invitations.id, w.invitationB.id));
    expect(row.revokedAt).toBeNull();
  });

  it("createRecoveryInvitation refuses a member of another group", async () => {
    const w = await setup();
    expect(
      await codeOf(
        createRecoveryInvitation(db, w.adminA.actor, { membershipId: w.memberB.membership.id }),
      ),
    ).toBe("NOT_FOUND");
    expect(await db.select().from(invitations).where(eq(invitations.groupId, w.groupA.id))).toEqual(
      [],
    );
  });

  it("changeMemberRole and removeMember refuse a member of another group", async () => {
    const w = await setup();
    const membershipId = w.memberB.membership.id;
    expect(
      await codeOf(changeMemberRole(db, w.adminA.actor, { membershipId, role: "ADMIN" })),
    ).toBe("NOT_FOUND");
    expect(await codeOf(removeMember(db, w.adminA.actor, { membershipId }))).toBe("NOT_FOUND");
    const [row] = await db.select().from(memberships).where(eq(memberships.id, membershipId));
    expect(row.role).toBe("MEMBER");
  });

  it("removing someone from A leaves their proposals and answers in B", async () => {
    const w = await setup();
    await removeMember(db, w.adminA.actor, { membershipId: w.sharedInA.membership.id });

    const proposals = await db
      .select()
      .from(watchlistEntries)
      .where(eq(watchlistEntries.profileId, w.sharedInB.actor.profileId));
    expect(proposals.map((row) => row.groupId)).toEqual([w.groupB.id]);
    expect((await listMembers(db, w.adminB.actor)).map((m) => m.displayName)).toContain("Shared");
  });
});

describe("lists", () => {
  it("getMemberWatchlist refuses someone who is not in the group", async () => {
    const w = await setup();
    expect(
      await codeOf(
        getMemberWatchlist(db, w.client, w.memberA.actor, w.memberB.actor.profileId, { now: NOW }),
      ),
    ).toBe("NOT_FOUND");
  });

  it("removeFromWatchlist removes the proposal in the actor's group only", async () => {
    const w = await setup();
    const [{ movieId }] = await db
      .select({ movieId: watchlistEntries.movieId })
      .from(watchlistEntries)
      .where(
        and(
          eq(watchlistEntries.groupId, w.groupA.id),
          eq(watchlistEntries.profileId, w.sharedInA.actor.profileId),
        ),
      );
    // Another member of A names the same movie: they have no entry of their own to remove.
    expect((await removeFromWatchlist(db, w.adminA.actor, movieId)).removed).toBe(false);

    expect((await removeFromWatchlist(db, w.sharedInA.actor, movieId)).removed).toBe(true);
    const left = await db
      .select()
      .from(watchlistEntries)
      .where(
        and(
          eq(watchlistEntries.movieId, movieId),
          eq(watchlistEntries.profileId, w.sharedInA.actor.profileId),
        ),
      );
    expect(left.map((row) => row.groupId)).toEqual([w.groupB.id]);
  });

  it("the pool only holds the group's own proposals", async () => {
    const w = await setup();
    const pool = await getSharedPool(db, w.client, w.memberA.actor, { now: NOW });
    expect(pool.candidates.map((c) => c.movie.tmdbId).sort()).toEqual([ONLY_IN_A, SHARED]);
  });

  it("a film watched in B is still proposable and drawable in A", async () => {
    const w = await setup();
    await addToWatchlist(db, w.client, w.memberA.actor, WATCHED_IN_B, { now: NOW });
    const pool = await getSharedPool(db, w.client, w.memberA.actor, { now: NOW });
    expect(pool.candidates.map((c) => c.movie.tmdbId)).toContain(WATCHED_IN_B);
  });
});

describe("selection", () => {
  it("a draw in A picks from A's proposals even while B has an active screening", async () => {
    const w = await setup();
    for (const ticket of [0, 1, 2, 3]) {
      const outcome = await drawMovie(
        db,
        w.client,
        w.adminA.actor,
        { scheduledFor: NEXT },
        { now: NOW, randomInt: ticketOf(ticket) },
      );
      expect(outcome.outcome).toBe("SELECTED");
      if (outcome.outcome !== "SELECTED") return;
      expect([ONLY_IN_A, SHARED]).toContain(outcome.screening.tmdbId);
      await cancelScreening(
        db,
        w.adminA.actor,
        outcome.screening.id,
        { reason: "Prova" },
        { now: NOW },
      );
    }
  });

  it("A and B can each have an active screening", async () => {
    const w = await setup();
    const outcome = await chooseMovie(
      db,
      w.client,
      w.adminA.actor,
      { tmdbId: ONLY_IN_A, scheduledFor: NEXT },
      { now: NOW },
    );
    expect(outcome.outcome).toBe("SELECTED");
    expect((await getCurrentScreening(db, w.adminB.actor))?.id).toBe(w.activeInB.id);
  });

  it("listSelectionHistory shows only the group's own runs", async () => {
    const w = await setup();
    expect(await listSelectionHistory(db, w.adminA.actor)).toEqual([]);
    expect((await listSelectionHistory(db, w.adminB.actor)).length).toBeGreaterThan(0);
  });
});

describe("history, statistics and audit", () => {
  it("another group's screenings do not appear in A's views", async () => {
    const w = await setup();
    expect(await getCurrentScreening(db, w.memberA.actor)).toBeNull();
    expect((await listScreeningHistory(db, w.memberA.actor)).total).toBe(0);
    expect((await listScreeningHistory(db, w.memberB.actor)).total).toBe(1);
    expect((await getGroupStats(db, w.memberA.actor)).screenings).toBe(0);
    expect((await getGroupStats(db, w.memberB.actor)).screenings).toBe(1);
  });

  it("the event readers ignore ids of another group", async () => {
    const w = await setup();
    const ids = [w.watchedInB.id, w.activeInB.id];
    expect((await loadSnapshots(db, w.groupB.id, ids)).size).toBeGreaterThan(0);
    expect((await loadSnapshots(db, w.groupA.id, ids)).size).toBe(0);
    expect((await loadScreeningThemes(db, w.groupA.id, ids)).size).toBe(0);
    expect(await loadEventPayloads(db, w.groupA.id, ids, "SELECTED")).toEqual([]);
    expect(await loadEventPayloads(db, w.groupB.id, ids, "SELECTED")).toHaveLength(2);
  });

  it("the audit log holds only the group's entries", async () => {
    const w = await setup();
    const entityIds = (page: Awaited<ReturnType<typeof listAuditLog>>) =>
      page.items.map((item) => item.entityId);
    const a = await listAuditLog(db, w.adminA.actor, { pageSize: 100 });
    const b = await listAuditLog(db, w.adminB.actor, { pageSize: 100 });
    expect(entityIds(a)).not.toContain(w.activeInB.id);
    expect(entityIds(b)).toContain(w.activeInB.id);
  });
});

describe("settings and features", () => {
  it("a change in A does not reach B", async () => {
    const w = await setup();
    await updateSettings(db, w.adminA.actor, { selectionMethod: "UNIFORM" });
    await setFeature(db, w.adminA.actor, "STATS", { enabled: false });

    expect((await getSettings(db, w.adminB.actor)).selectionMethod).not.toBe("UNIFORM");
    const [stats] = await db
      .select()
      .from(groupFeatures)
      .where(and(eq(groupFeatures.groupId, w.groupB.id), eq(groupFeatures.feature, "STATS")));
    expect(stats.enabled).toBe(true);
  });

  it("a date announced in A is not B's, and B cannot withdraw it", async () => {
    const w = await setup();
    const evening = new Date(NOW.getTime() + 4 * 24 * 60 * 60 * 1000);
    await announceScreeningDate(db, w.adminA.actor, { scheduledFor: evening }, { now: NOW });
    expect(await getAnnouncedScreeningDate(db, w.adminB.actor, { now: NOW })).toBeNull();
    await clearScreeningDate(db, w.adminB.actor);
    expect(await getAnnouncedScreeningDate(db, w.adminA.actor, { now: NOW })).toEqual(evening);
  });

  it("an answer for A's evening is not one for B's, even from someone in both and on the same date", async () => {
    const w = await setup();
    // B's evening is open; an announcement needs none.
    await cancelScreening(db, w.adminB.actor, w.activeInB.id, { reason: "Prova" }, { now: NOW });
    const evening = new Date(NOW.getTime() + 4 * 24 * 60 * 60 * 1000);
    await announceScreeningDate(db, w.adminA.actor, { scheduledFor: evening }, { now: NOW });
    await announceScreeningDate(db, w.adminB.actor, { scheduledFor: evening }, { now: NOW });
    await setEveningAttendance(db, w.sharedInA.actor, "YES", { now: NOW });

    expect((await getEveningAttendance(db, w.sharedInA.actor, { now: NOW }))?.mine).toBe("YES");
    const inB = await getEveningAttendance(db, w.sharedInB.actor, { now: NOW });
    expect(inB?.mine).toBeNull();
    expect(inB?.responses).toEqual([]);
    await clearScreeningDate(db, w.adminB.actor);
    expect((await getEveningAttendance(db, w.sharedInA.actor, { now: NOW }))?.mine).toBe("YES");
  });
});

describe("locks", () => {
  it("a lock held on A does not make B wait", async () => {
    const w = await setup();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held!: () => void;
    const ready = new Promise<void>((resolve) => {
      held = resolve;
    });
    const holding = db.transaction(async (tx) => {
      await lockGroup(tx, w.groupA.id);
      held();
      await gate;
    });
    await ready;
    try {
      await expect(setAttendance(db, w.memberB.actor, w.activeInB.id, "YES")).resolves.toBe("YES");
    } finally {
      release();
      await holding;
    }
  });
});
