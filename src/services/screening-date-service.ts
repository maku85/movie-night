import { and, eq, ne } from "drizzle-orm";
import { eveningAttendance, groupSettings } from "@/lib/db/schema";
import { lockGroup, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { recordAudit } from "./audit-service";
import { type Actor, assertAdmin, assertMember } from "./authorization";
import { activeConflict, activeScreening, assertScheduleDate } from "./screening-queries";

/** An announced evening stays the next one until its night is over, so a late draw still uses it. */
const ANNOUNCEMENT_GRACE_MS = 12 * 60 * 60 * 1000;

/** The announced date, unless its evening has gone by: then there is no announcement. */
export function liveAnnouncedDate(date: Date | null, now: Date): Date | null {
  return date !== null && date.getTime() >= now.getTime() - ANNOUNCEMENT_GRACE_MS ? date : null;
}

async function loadAnnouncedDate(db: Database, groupId: string): Promise<Date | null> {
  const [row] = await db
    .select({ at: groupSettings.announcedScreeningAt })
    .from(groupSettings)
    .where(eq(groupSettings.groupId, groupId))
    .limit(1);
  return row?.at ?? null;
}

/** The announced date if its evening has not gone by; no role check (callers do it). */
export async function loadLiveAnnouncedDate(
  db: Database,
  groupId: string,
  now: Date,
): Promise<Date | null> {
  return liveAnnouncedDate(await loadAnnouncedDate(db, groupId), now);
}

/** Any member can read the date announced for the next evening. */
export async function getAnnouncedScreeningDate(
  db: Database,
  actor: Actor,
  { now = new Date() }: { now?: Date } = {},
): Promise<Date | null> {
  await assertMember(db, actor);
  return liveAnnouncedDate(await loadAnnouncedDate(db, actor.groupId), now);
}

/**
 * Announces the date of the next evening before its movie is picked; the group sees it on the
 * Home and the draw or the choice takes it. With a screening already active the date is changed
 * by postponing it instead, so that is refused, under the group lock as the draw checks it.
 */
export async function announceScreeningDate(
  db: Database,
  actor: Actor,
  input: { scheduledFor: Date },
  { now = new Date() }: { now?: Date } = {},
): Promise<Date> {
  await assertAdmin(db, actor);
  assertScheduleDate(input.scheduledFor, now);

  return withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertAdmin(tx, actor);
    const active = await activeScreening(tx, actor.groupId);
    if (active) {
      throw activeConflict(active);
    }
    await tx
      .update(groupSettings)
      .set({ announcedScreeningAt: input.scheduledFor, updatedBy: actor.profileId })
      .where(eq(groupSettings.groupId, actor.groupId));
    // Answers were given for a date: on another one they would paint a wrong picture (as when a
    // screening is postponed). Confirming the same date again keeps them.
    await tx
      .delete(eveningAttendance)
      .where(
        and(
          eq(eveningAttendance.groupId, actor.groupId),
          ne(eveningAttendance.scheduledFor, input.scheduledFor),
        ),
      );
    await recordAudit(tx, {
      groupId: actor.groupId,
      actorProfileId: actor.profileId,
      action: "screening_date.announced",
      entityType: "group",
      entityId: actor.groupId,
      details: { scheduledFor: input.scheduledFor.toISOString() },
    });
    return input.scheduledFor;
  });
}

/** Withdraws the announced date: the evening has no date until the movie is picked. */
export async function clearScreeningDate(db: Database, actor: Actor): Promise<void> {
  await assertAdmin(db, actor);

  await withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertAdmin(tx, actor);
    await tx.delete(eveningAttendance).where(eq(eveningAttendance.groupId, actor.groupId));
    if ((await loadAnnouncedDate(tx, actor.groupId)) === null) {
      return;
    }
    await tx
      .update(groupSettings)
      .set({ announcedScreeningAt: null, updatedBy: actor.profileId })
      .where(eq(groupSettings.groupId, actor.groupId));
    await recordAudit(tx, {
      groupId: actor.groupId,
      actorProfileId: actor.profileId,
      action: "screening_date.cleared",
      entityType: "group",
      entityId: actor.groupId,
      details: {},
    });
  });
}
