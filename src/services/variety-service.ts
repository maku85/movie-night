import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { groupFeatures, movies, screeningEvents, screenings } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { type VarietyConfig, varietyConfigSchema } from "@/lib/validation/features";

/** The anti-repetition options, or null when the feature is off. Missing options take defaults. */
export async function loadVarietyConfig(
  db: Database,
  groupId: string,
): Promise<VarietyConfig | null> {
  const [row] = await db
    .select({ enabled: groupFeatures.enabled, config: groupFeatures.config })
    .from(groupFeatures)
    .where(and(eq(groupFeatures.groupId, groupId), eq(groupFeatures.feature, "VARIETY")))
    .limit(1);
  if (!row?.enabled) {
    return null;
  }
  const parsed = varietyConfigSchema.safeParse(row.config ?? {});
  return parsed.success ? parsed.data : varietyConfigSchema.parse({});
}

export type RecentGenre = { id: number; name: string };

/** The genres of the last `count` evenings that were watched, each genre once, by id. */
export async function loadRecentGenres(
  db: Database,
  groupId: string,
  count: number,
): Promise<RecentGenre[]> {
  const rows = await db
    .select({ genres: movies.genres })
    .from(screenings)
    .innerJoin(movies, eq(movies.id, screenings.movieId))
    .where(and(eq(screenings.groupId, groupId), eq(screenings.status, "WATCHED")))
    .orderBy(desc(screenings.watchedAt), desc(screenings.id))
    .limit(count);
  const byId = new Map<number, RecentGenre>();
  for (const row of rows) {
    for (const genre of row.genres) {
      byId.set(genre.id, { id: genre.id, name: genre.name });
    }
  }
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

/**
 * The refusals that depend on the request, not on the data: asking for anti-repetition with the
 * uniform method, with the genre wheel or the member draw, or with the feature off. Without a request it applies when it can.
 */
export function shouldAvoidRepeats(
  requested: boolean | undefined,
  method: "WEIGHTED" | "UNIFORM",
  config: VarietyConfig | null,
  otherMechanism = false,
): boolean {
  if (requested === true && otherMechanism) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "Anti-repetition is not available with the genre wheel or the member draw",
    );
  }
  if (requested === true && method === "UNIFORM") {
    throw new DomainError(
      "VALIDATION_ERROR",
      "Anti-repetition is not available with the uniform method",
    );
  }
  if (requested === true && config === null) {
    throw new DomainError("FEATURE_DISABLED", "This feature is not enabled", {
      feature: "VARIETY",
    });
  }
  return requested !== false && config !== null && method === "WEIGHTED" && !otherMechanism;
}

const varietyPayloadSchema = z.object({
  applied: z.boolean(),
  recentCount: z.number(),
  factor: z.number(),
  recentGenres: z.array(z.string()),
  ignoredGenres: z.array(z.string()),
  weights: z.array(z.object({ movieId: z.string(), base: z.number(), final: z.number() })),
});

export type VarietyPayload = z.infer<typeof varietyPayloadSchema>;

/** What the anti-repetition did to each screening's draw, from its frozen SELECTED event. */
export async function loadScreeningVariety(
  db: Database,
  screeningIds: readonly string[],
): Promise<Map<string, VarietyPayload>> {
  const result = new Map<string, VarietyPayload>();
  if (screeningIds.length === 0) {
    return result;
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
    const parsed = varietyPayloadSchema.safeParse(
      (row.payload as { variety?: unknown } | null)?.variety,
    );
    if (parsed.success) {
      result.set(row.screeningId, parsed.data);
    }
  }
  return result;
}
