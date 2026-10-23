import { eq } from "drizzle-orm";
import { groupSettings } from "@/lib/db/schema";
import { lockGroup, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { recordAudit } from "./audit-service";
import { type Actor, assertAdmin } from "./authorization";

export type GroupSettings = {
  selectionMethod: "WEIGHTED" | "UNIFORM" | "ADMIN_CHOICE";
  includeRentals: boolean;
  screeningDayOfWeek: number | null;
  /** `HH:MM`. */
  screeningTime: string | null;
  timezone: string;
  countryCode: string;
};

export type SettingsChange = Partial<
  Pick<GroupSettings, "selectionMethod" | "includeRentals" | "screeningDayOfWeek" | "screeningTime">
>;

function toSettings(row: typeof groupSettings.$inferSelect): GroupSettings {
  return {
    selectionMethod: row.selectionMethod,
    includeRentals: row.includeRentals,
    screeningDayOfWeek: row.screeningDayOfWeek,
    screeningTime: row.screeningTime ? row.screeningTime.slice(0, 5) : null,
    timezone: row.timezone,
    countryCode: row.countryCode.trim(),
  };
}

export async function getSettings(db: Database, actor: Actor): Promise<GroupSettings> {
  await assertAdmin(db, actor);
  const [row] = await db
    .select()
    .from(groupSettings)
    .where(eq(groupSettings.groupId, actor.groupId))
    .limit(1);
  if (!row) {
    throw new DomainError("NOT_FOUND", "Group settings not found");
  }
  return toSettings(row);
}

const EDITABLE = [
  "selectionMethod",
  "includeRentals",
  "screeningDayOfWeek",
  "screeningTime",
] as const;

/**
 * Changes the group's settings. Only the fields given are touched. The usual screening day and
 * time go together: both set, or both cleared. The time zone and the country are fixed for now.
 */
export async function updateSettings(
  db: Database,
  actor: Actor,
  change: SettingsChange,
): Promise<GroupSettings> {
  await assertAdmin(db, actor);

  return withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertAdmin(tx, actor);

    const [row] = await tx
      .select()
      .from(groupSettings)
      .where(eq(groupSettings.groupId, actor.groupId))
      .limit(1);
    if (!row) {
      throw new DomainError("NOT_FOUND", "Group settings not found");
    }
    const before = toSettings(row);
    const after: GroupSettings = { ...before, ...change };

    if ((after.screeningDayOfWeek === null) !== (after.screeningTime === null)) {
      throw new DomainError("VALIDATION_ERROR", "The usual day and time go together");
    }

    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const key of EDITABLE) {
      if (before[key] !== after[key]) {
        changes[key] = { from: before[key], to: after[key] };
      }
    }
    if (Object.keys(changes).length === 0) {
      return before;
    }

    await tx
      .update(groupSettings)
      .set({
        selectionMethod: after.selectionMethod,
        includeRentals: after.includeRentals,
        screeningDayOfWeek: after.screeningDayOfWeek,
        screeningTime: after.screeningTime,
        updatedBy: actor.profileId,
      })
      .where(eq(groupSettings.groupId, actor.groupId));
    await recordAudit(tx, {
      groupId: actor.groupId,
      actorProfileId: actor.profileId,
      action: "settings.updated",
      entityType: "group_settings",
      entityId: row.id,
      details: { changes },
    });
    return after;
  });
}
