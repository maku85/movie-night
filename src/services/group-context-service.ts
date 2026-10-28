import { eq } from "drizzle-orm";
import { groupProviders, groupSettings } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { allowedMonetizationTypes } from "@/lib/tmdb/eligibility";
import type { MonetizationType } from "@/lib/tmdb/types";

export type GroupContext = {
  groupId: string;
  region: string;
  includeRentals: boolean;
  selectionMethod: "WEIGHTED" | "UNIFORM" | "ADMIN_CHOICE";
  timeZone: string;
  /** The group's usual screening slot, when configured. */
  screeningSlot: { dayOfWeek: number; time: string } | null;
  /** The date announced for the next evening, as stored: check it with `liveAnnouncedDate`. */
  announcedDate: Date | null;
  allowedTypes: MonetizationType[];
  providers: { id: number; name: string }[];
  providerIds: Set<number>;
};

/** What decides eligibility for a group: its country, its rental policy and its providers. */
export async function loadGroupContext(db: Database, groupId: string): Promise<GroupContext> {
  const [settings] = await db
    .select()
    .from(groupSettings)
    .where(eq(groupSettings.groupId, groupId))
    .limit(1);
  if (!settings) {
    throw new DomainError("NOT_FOUND", "Group settings not found");
  }
  const rows = await db
    .select({ id: groupProviders.tmdbProviderId, name: groupProviders.providerName })
    .from(groupProviders)
    .where(eq(groupProviders.groupId, groupId));

  return {
    groupId,
    region: settings.countryCode.toUpperCase(),
    includeRentals: settings.includeRentals,
    selectionMethod: settings.selectionMethod,
    timeZone: settings.timezone,
    screeningSlot:
      settings.screeningDayOfWeek !== null && settings.screeningTime !== null
        ? { dayOfWeek: settings.screeningDayOfWeek, time: settings.screeningTime }
        : null,
    announcedDate: settings.announcedScreeningAt,
    allowedTypes: allowedMonetizationTypes(settings.includeRentals),
    providers: rows,
    providerIds: new Set(rows.map((row) => row.id)),
  };
}
