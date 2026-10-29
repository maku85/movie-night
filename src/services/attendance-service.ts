import { and, asc, eq, inArray } from "drizzle-orm";
import {
  eveningAttendance,
  memberships,
  profiles,
  screeningAttendance,
  screeningRatings,
  screenings,
} from "@/lib/db/schema";
import { lockGroup, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { type Actor, assertMember } from "./authorization";
import { assertFeatureEnabled } from "./feature-service";
import { loadLiveAnnouncedDate } from "./screening-date-service";
import { ACTIVE_STATUSES, activeConflict, activeScreening } from "./screening-queries";

export type AttendanceStatus = "YES" | "NO" | "MAYBE";

export type AttendanceEntry = {
  profileId: string;
  displayName: string;
  status: AttendanceStatus;
};

export type ScreeningAttendance = AttendanceSummary & { screeningId: string };

/** The answers for the evening announced before its movie is picked (no screening yet). */
export type EveningAttendance = AttendanceSummary & { scheduledFor: Date };

export type AttendanceSummary = {
  /** Everyone who answered, by name. */
  responses: AttendanceEntry[];
  /** Members who have not answered yet; only filled in for administrators, and only while the screening is active. */
  pending: { profileId: string; displayName: string }[];
  /** The viewer's own answer, if any. */
  mine: AttendanceStatus | null;
};

/**
 * Records the signed-in member's own answer. Before the screening it is "yes / maybe / no"; once
 * it is watched it records who actually came ("yes" or "no" only), and the member can correct it.
 * A cancelled screening takes no answers. Nobody can answer for someone else: the profile always
 * comes from the actor.
 */
export async function setAttendance(
  db: Database,
  actor: Actor,
  screeningId: string,
  status: AttendanceStatus,
): Promise<AttendanceStatus> {
  await assertMember(db, actor);

  return withTransaction(db, async (tx) => {
    // The same lock as postponing, so an answer cannot slip in while the answers are cleared.
    await lockGroup(tx, actor.groupId);
    await assertMember(tx, actor);
    await assertFeatureEnabled(tx, actor.groupId, "ATTENDANCE");

    const [screening] = await tx
      .select({ status: screenings.status })
      .from(screenings)
      .where(and(eq(screenings.id, screeningId), eq(screenings.groupId, actor.groupId)))
      .limit(1);
    if (!screening) {
      throw new DomainError("NOT_FOUND", "Screening not found");
    }
    if (screening.status === "CANCELLED") {
      throw new DomainError("INVALID_SCREENING_TRANSITION", "The screening is closed", {
        status: screening.status,
      });
    }
    if (screening.status === "WATCHED" && status === "MAYBE") {
      throw new DomainError("VALIDATION_ERROR", "After the screening the answer is yes or no");
    }

    await tx
      .insert(screeningAttendance)
      .values({ screeningId, profileId: actor.profileId, status })
      .onConflictDoUpdate({
        target: [screeningAttendance.screeningId, screeningAttendance.profileId],
        set: { status },
      });
    // Saying "I wasn't there" takes back the vote that depended on being there. This runs
    // whether or not ratings are on, so a vote never survives its attendance.
    if (screening.status === "WATCHED" && status === "NO") {
      await tx
        .delete(screeningRatings)
        .where(
          and(
            eq(screeningRatings.screeningId, screeningId),
            eq(screeningRatings.profileId, actor.profileId),
          ),
        );
    }
    return status;
  });
}

/** The answers for a set of screenings, and the viewer's own. Any member can read them. */
export async function getAttendance(
  db: Database,
  actor: Actor,
  screeningIds: readonly string[],
): Promise<Map<string, ScreeningAttendance>> {
  const role = await assertMember(db, actor);
  await assertFeatureEnabled(db, actor.groupId, "ATTENDANCE");

  const result = new Map<string, ScreeningAttendance>();
  if (screeningIds.length === 0) {
    return result;
  }
  const rows = await db
    .select({
      screeningId: screeningAttendance.screeningId,
      profileId: screeningAttendance.profileId,
      displayName: profiles.displayName,
      status: screeningAttendance.status,
    })
    .from(screeningAttendance)
    .innerJoin(screenings, eq(screenings.id, screeningAttendance.screeningId))
    .innerJoin(profiles, eq(profiles.id, screeningAttendance.profileId))
    .where(
      and(
        inArray(screeningAttendance.screeningId, [...screeningIds]),
        eq(screenings.groupId, actor.groupId),
      ),
    )
    .orderBy(asc(profiles.displayName), asc(profiles.id));

  for (const screeningId of screeningIds) {
    result.set(screeningId, { screeningId, responses: [], pending: [], mine: null });
  }
  for (const row of rows) {
    const entry = result.get(row.screeningId);
    if (!entry) continue;
    entry.responses.push({
      profileId: row.profileId,
      displayName: row.displayName,
      status: row.status,
    });
    if (row.profileId === actor.profileId) entry.mine = row.status;
  }

  if (role === "ADMIN") {
    const activeIds = await db
      .select({ id: screenings.id })
      .from(screenings)
      .where(
        and(
          inArray(screenings.id, [...screeningIds]),
          eq(screenings.groupId, actor.groupId),
          inArray(screenings.status, ACTIVE_STATUSES),
        ),
      );
    const members = await db
      .select({ profileId: profiles.id, displayName: profiles.displayName })
      .from(memberships)
      .innerJoin(profiles, eq(profiles.id, memberships.profileId))
      .where(eq(memberships.groupId, actor.groupId))
      .orderBy(asc(profiles.displayName), asc(profiles.id));
    for (const { id } of activeIds) {
      const entry = result.get(id);
      if (!entry) continue;
      const answered = new Set(entry.responses.map((response) => response.profileId));
      entry.pending = members.filter((member) => !answered.has(member.profileId));
    }
  }
  return result;
}

/** Members of the group who have not answered, by name; for administrators only. */
async function pendingMembers(
  db: Database,
  groupId: string,
  answered: readonly AttendanceEntry[],
): Promise<{ profileId: string; displayName: string }[]> {
  const members = await db
    .select({ profileId: profiles.id, displayName: profiles.displayName })
    .from(memberships)
    .innerJoin(profiles, eq(profiles.id, memberships.profileId))
    .where(eq(memberships.groupId, groupId))
    .orderBy(asc(profiles.displayName), asc(profiles.id));
  const ids = new Set(answered.map((entry) => entry.profileId));
  return members.filter((member) => !ids.has(member.profileId));
}

/**
 * Records the signed-in member's answer for the evening whose date is announced but whose movie is
 * not picked yet. Refused without a live announcement (`NO_EVENING_DATE`) and once the screening
 * exists (`SCREENING_ACTIVE`: the answer then goes on the screening). Under the group lock, like
 * announcing a date and picking the movie, so an answer cannot slip in while they clear or move
 * the answers.
 */
export async function setEveningAttendance(
  db: Database,
  actor: Actor,
  status: AttendanceStatus,
  { now = new Date() }: { now?: Date } = {},
): Promise<AttendanceStatus> {
  await assertMember(db, actor);

  return withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertMember(tx, actor);
    await assertFeatureEnabled(tx, actor.groupId, "ATTENDANCE");
    const active = await activeScreening(tx, actor.groupId);
    if (active) {
      throw activeConflict(active);
    }
    const scheduledFor = await loadLiveAnnouncedDate(tx, actor.groupId, now);
    if (!scheduledFor) {
      throw new DomainError("NO_EVENING_DATE", "No evening date is announced");
    }
    await tx
      .insert(eveningAttendance)
      .values({ groupId: actor.groupId, profileId: actor.profileId, scheduledFor, status })
      .onConflictDoUpdate({
        target: [eveningAttendance.groupId, eveningAttendance.profileId],
        set: { scheduledFor, status },
      });
    return status;
  });
}

/**
 * The answers for the announced evening, or null when no date is announced. Answers given for
 * another date do not count. Any member can read them; administrators also see who has not
 * answered.
 */
export async function getEveningAttendance(
  db: Database,
  actor: Actor,
  { now = new Date() }: { now?: Date } = {},
): Promise<EveningAttendance | null> {
  const role = await assertMember(db, actor);
  await assertFeatureEnabled(db, actor.groupId, "ATTENDANCE");
  const scheduledFor = await loadLiveAnnouncedDate(db, actor.groupId, now);
  if (!scheduledFor) {
    return null;
  }
  const rows = await db
    .select({
      profileId: eveningAttendance.profileId,
      displayName: profiles.displayName,
      status: eveningAttendance.status,
    })
    .from(eveningAttendance)
    .innerJoin(profiles, eq(profiles.id, eveningAttendance.profileId))
    .where(
      and(
        eq(eveningAttendance.groupId, actor.groupId),
        eq(eveningAttendance.scheduledFor, scheduledFor),
      ),
    )
    .orderBy(asc(profiles.displayName), asc(profiles.id));
  return {
    scheduledFor,
    responses: rows,
    pending: role === "ADMIN" ? await pendingMembers(db, actor.groupId, rows) : [],
    mine: rows.find((row) => row.profileId === actor.profileId)?.status ?? null,
  };
}

/**
 * Moves the answers for the announced evening onto the screening just created for it, then clears
 * them. Answers for another date are dropped: "I'm in on Friday" says nothing about Saturday.
 * Run by `recordSelection` inside its transaction, under the group lock.
 */
export async function moveEveningAttendance(
  tx: Database,
  groupId: string,
  screening: { id: string; scheduledFor: Date | null },
): Promise<void> {
  if (screening.scheduledFor) {
    const answers = await tx
      .select({ profileId: eveningAttendance.profileId, status: eveningAttendance.status })
      .from(eveningAttendance)
      .where(
        and(
          eq(eveningAttendance.groupId, groupId),
          eq(eveningAttendance.scheduledFor, screening.scheduledFor),
        ),
      );
    if (answers.length > 0) {
      await tx
        .insert(screeningAttendance)
        .values(answers.map((answer) => ({ screeningId: screening.id, ...answer })));
    }
  }
  await tx.delete(eveningAttendance).where(eq(eveningAttendance.groupId, groupId));
}
