import { and, eq, inArray } from "drizzle-orm";
import { groupFeatures, screeningEvents } from "@/lib/db/schema";
import { lockGroup, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { type Theme, themeSchema } from "@/lib/validation/features";
import { recordAudit } from "./audit-service";
import { type Actor, assertAdmin, assertMember } from "./authorization";
import { assertFeatureEnabled } from "./feature-service";
import { activeScreening } from "./screening-queries";

/**
 * The theme announced for the next evening, or null: none announced, or the feature is off. A
 * theme left over from before the feature was switched off is ignored, not deleted.
 */
export async function loadActiveTheme(db: Database, groupId: string): Promise<Theme | null> {
  const [row] = await db
    .select({ enabled: groupFeatures.enabled, config: groupFeatures.config })
    .from(groupFeatures)
    .where(and(eq(groupFeatures.groupId, groupId), eq(groupFeatures.feature, "THEME")))
    .limit(1);
  if (!row?.enabled) {
    return null;
  }
  const config = row.config as { nextTheme?: unknown } | null;
  const parsed = themeSchema.safeParse(config?.nextTheme);
  return parsed.success ? parsed.data : null;
}

/** Any member can read the announced theme. */
export async function getNextTheme(db: Database, actor: Actor): Promise<Theme | null> {
  await assertMember(db, actor);
  return loadActiveTheme(db, actor.groupId);
}

function parseTheme(input: unknown): Theme {
  const parsed = themeSchema.safeParse(input);
  if (!parsed.success) {
    throw new DomainError("VALIDATION_ERROR", "Invalid theme");
  }
  return parsed.data;
}

/**
 * Announces the theme of the next evening, replacing any earlier one. Changing it while a
 * screening is active would make the movie already chosen inconsistent with the theme, so that
 * is refused; the check runs under the group lock, as the draw does.
 */
export async function announceTheme(db: Database, actor: Actor, input: unknown): Promise<Theme> {
  await assertAdmin(db, actor);
  const theme = parseTheme(input);

  return withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertAdmin(tx, actor);
    await assertFeatureEnabled(tx, actor.groupId, "THEME");
    if (await activeScreening(tx, actor.groupId)) {
      throw new DomainError("THEME_LOCKED", "A screening is active");
    }
    await tx
      .update(groupFeatures)
      .set({ config: { nextTheme: theme }, updatedBy: actor.profileId })
      .where(and(eq(groupFeatures.groupId, actor.groupId), eq(groupFeatures.feature, "THEME")));
    await recordAudit(tx, {
      groupId: actor.groupId,
      actorProfileId: actor.profileId,
      action: "theme.announced",
      entityType: "group_feature",
      details: { feature: "THEME", theme },
    });
    return theme;
  });
}

/** Removes the announced theme. Nothing to remove is not an error. */
export async function clearTheme(db: Database, actor: Actor): Promise<void> {
  await assertAdmin(db, actor);

  await withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertAdmin(tx, actor);
    await assertFeatureEnabled(tx, actor.groupId, "THEME");
    if (await activeScreening(tx, actor.groupId)) {
      throw new DomainError("THEME_LOCKED", "A screening is active");
    }
    await removeTheme(tx, actor, "ADMIN");
  });
}

async function removeTheme(tx: Database, actor: Actor, reason: "ADMIN" | "WATCHED") {
  const [row] = await tx
    .select({ config: groupFeatures.config })
    .from(groupFeatures)
    .where(and(eq(groupFeatures.groupId, actor.groupId), eq(groupFeatures.feature, "THEME")))
    .limit(1);
  if (!row || (row.config as { nextTheme?: unknown } | null)?.nextTheme === undefined) {
    return;
  }
  await tx
    .update(groupFeatures)
    .set({ config: {}, updatedBy: actor.profileId })
    .where(and(eq(groupFeatures.groupId, actor.groupId), eq(groupFeatures.feature, "THEME")));
  await recordAudit(tx, {
    groupId: actor.groupId,
    actorProfileId: actor.profileId,
    action: "theme.cleared",
    entityType: "group_feature",
    details: { feature: "THEME", reason },
  });
}

/**
 * Called by `transition()` inside its transaction when a screening is watched: if that evening
 * was drawn under a theme, the theme is used up. A screening chosen by hand carries no theme, so
 * the announced one stays for the next draw.
 */
export async function clearThemeOfWatchedScreening(
  tx: Database,
  actor: Actor,
  screeningId: string,
): Promise<void> {
  if ((await loadScreeningThemes(tx, [screeningId])).has(screeningId)) {
    await removeTheme(tx, actor, "WATCHED");
  }
}

/** The theme each screening was drawn under, from its frozen SELECTED event. */
export async function loadScreeningThemes(
  db: Database,
  screeningIds: readonly string[],
): Promise<Map<string, Theme>> {
  const themes = new Map<string, Theme>();
  if (screeningIds.length === 0) {
    return themes;
  }
  const rows = await db
    .select({ screeningId: screeningEvents.screeningId, payload: screeningEvents.payload })
    .from(screeningEvents)
    .where(
      and(
        inArray(screeningEvents.screeningId, [...screeningIds]),
        eq(screeningEvents.eventType, "SELECTED"),
      ),
    );
  for (const row of rows) {
    const payload = row.payload as { theme?: unknown } | null;
    const parsed = themeSchema.safeParse(payload?.theme);
    if (parsed.success) {
      themes.set(row.screeningId, parsed.data);
    }
  }
  return themes;
}
