import { and, asc, eq, inArray } from "drizzle-orm";
import {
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
import { ACTIVE_STATUSES } from "./screening-queries";

export type AttendanceStatus = "YES" | "NO" | "MAYBE";

export type AttendanceEntry = {
  profileId: string;
  displayName: string;
  status: AttendanceStatus;
};

export type ScreeningAttendance = {
  screeningId: string;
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
