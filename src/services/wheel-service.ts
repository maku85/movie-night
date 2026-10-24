import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { screeningEvents } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import type { Theme } from "@/lib/validation/features";
import { isFeatureEnabled } from "./feature-service";

/**
 * Whether this draw uses the genre wheel. The wheel is a choice made per draw, never a default.
 * It cannot be combined with a theme that already names a genre (the genre would be decided
 * twice) nor with the anti-repetition (a penalty would break the promise that every genre is as
 * likely as any other), so those requests are refused instead of one of them being dropped.
 * Run it under the group lock, with the theme read under the same lock.
 */
export async function shouldUseWheel(
  db: Database,
  groupId: string,
  requested: boolean | undefined,
  theme: Theme | null,
): Promise<boolean> {
  if (requested !== true) {
    return false;
  }
  if (!(await isFeatureEnabled(db, groupId, "GENRE_WHEEL"))) {
    throw new DomainError("FEATURE_DISABLED", "This feature is not enabled", {
      feature: "GENRE_WHEEL",
    });
  }
  if (theme?.genres) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "The genre wheel is not available when the theme is a genre",
    );
  }
  return true;
}

const wheelPayloadSchema = z.object({
  baseMethod: z.enum(["WEIGHTED", "UNIFORM"]),
  genre: z.object({ id: z.number(), name: z.string() }),
  genres: z.array(z.object({ id: z.number(), name: z.string(), movies: z.number() })),
});

export type WheelPayload = z.infer<typeof wheelPayloadSchema>;

/** The genre each screening's wheel landed on, from its frozen SELECTED event. */
export async function loadScreeningWheels(
  db: Database,
  screeningIds: readonly string[],
): Promise<Map<string, WheelPayload>> {
  const result = new Map<string, WheelPayload>();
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
    const parsed = wheelPayloadSchema.safeParse((row.payload as { wheel?: unknown } | null)?.wheel);
    if (parsed.success) {
      result.set(row.screeningId, parsed.data);
    }
  }
  return result;
}
