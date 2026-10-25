import { and, eq } from "drizzle-orm";
import { groupFeatures } from "@/lib/db/schema";
import { lockGroup, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { type RandomInt, secureRandomInt } from "@/lib/selection/random";
import { pickThemeGenre, type ThemeGenreDraw } from "@/lib/selection/theme-genre";
import type { TmdbClient } from "@/lib/tmdb/types";
import { DEFAULT_VARIETY, type Theme, themeSchema } from "@/lib/validation/features";
import { recordAudit } from "./audit-service";
import { type Actor, assertAdmin, assertMember } from "./authorization";
import { assertFeatureEnabled } from "./feature-service";
import { activeScreening, loadEventPayloads } from "./screening-queries";
import { loadRecentGenres, loadVarietyConfig } from "./variety-service";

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
    await saveTheme(tx, actor, theme, {});
    return theme;
  });
}

/** Writes the announced theme and its audit entry. Run under the group lock, admin checked. */
async function saveTheme(tx: Database, actor: Actor, theme: Theme, extra: Record<string, unknown>) {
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
    details: { feature: "THEME", theme, ...extra },
  });
}

export type ThemeGenreOutcome = ThemeGenreDraw & { theme: Theme };

/**
 * Draws the genre of the next evening at random and announces it as the theme. Every genre has
 * the same chance except those of the last watched evenings, which sit out (as many evenings as
 * the anti-repetition counts, 2 when it is off). Members then propose what they like; the draw
 * of the movie filters by this genre like any theme. Needs both the theme and the genre wheel.
 * The genre list comes from TMDB before the transaction, never inside it.
 */
export async function drawThemeGenre(
  db: Database,
  client: TmdbClient,
  actor: Actor,
  { randomInt = secureRandomInt }: { randomInt?: RandomInt } = {},
): Promise<ThemeGenreOutcome> {
  await assertAdmin(db, actor);
  const genres = await client.getGenres();

  return withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertAdmin(tx, actor);
    await assertFeatureEnabled(tx, actor.groupId, "THEME");
    await assertFeatureEnabled(tx, actor.groupId, "GENRE_WHEEL");
    const variety = await loadVarietyConfig(tx, actor.groupId);
    const recent = await loadRecentGenres(
      tx,
      actor.groupId,
      variety?.recentCount ?? DEFAULT_VARIETY.recentCount,
    );
    const draw = pickThemeGenre(
      genres,
      recent.map((genre) => genre.id),
      randomInt,
    );
    const theme: Theme = { genres: [draw.genre] };
    await saveTheme(tx, actor, theme, {
      drawnGenre: draw.genre.name,
      excludedGenres: draw.excluded.map((genre) => genre.name),
    });
    return { ...draw, theme };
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
  if ((await loadScreeningThemes(tx, actor.groupId, [screeningId])).has(screeningId)) {
    await removeTheme(tx, actor, "WATCHED");
  }
}

/** The theme each screening was drawn under, from its frozen SELECTED event. */
export async function loadScreeningThemes(
  db: Database,
  groupId: string,
  screeningIds: readonly string[],
): Promise<Map<string, Theme>> {
  const themes = new Map<string, Theme>();
  if (screeningIds.length === 0) {
    return themes;
  }
  const rows = await loadEventPayloads(db, groupId, screeningIds, "SELECTED");
  for (const row of rows) {
    const payload = row.payload as { theme?: unknown } | null;
    const parsed = themeSchema.safeParse(payload?.theme);
    if (parsed.success) {
      themes.set(row.screeningId, parsed.data);
    }
  }
  return themes;
}
