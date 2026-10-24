import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { screeningEvents, screenings } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { isFeatureEnabled } from "./feature-service";

/**
 * Whether this draw picks a member first. Like the genre wheel it is a choice made per draw,
 * never a default, and it is refused (not silently reduced) together with the other mechanisms.
 * Run it under the group lock.
 */
export async function shouldUseMemberDraw(
  db: Database,
  groupId: string,
  requested: boolean | undefined,
  genreWheel: boolean,
): Promise<boolean> {
  if (requested !== true) {
    return false;
  }
  if (genreWheel) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "The member draw is not available with the genre wheel",
    );
  }
  if (!(await isFeatureEnabled(db, groupId, "MEMBER_DRAW"))) {
    throw new DomainError("FEATURE_DISABLED", "This feature is not enabled", {
      feature: "MEMBER_DRAW",
    });
  }
  return true;
}

const memberDrawPayloadSchema = z.object({
  member: z.object({ id: z.string(), name: z.string() }),
  movies: z.number(),
  round: z.array(z.object({ id: z.string(), name: z.string(), movies: z.number() })),
  restarted: z.boolean(),
  /** Everyone drawn in the current round once this draw is done. */
  lap: z.array(z.string()),
});

export type MemberDrawPayload = z.infer<typeof memberDrawPayloadSchema>;

/**
 * The members already drawn in the group's current round: the `lap` frozen by the latest member
 * draw whose evening was not cancelled (a cancelled evening did not happen, so it does not use up
 * the member's turn). Empty when there is none. Run it under the group lock.
 */
export async function loadMemberLap(db: Database, groupId: string): Promise<string[]> {
  const [row] = await db
    .select({ payload: screeningEvents.payload })
    .from(screeningEvents)
    .innerJoin(screenings, eq(screenings.id, screeningEvents.screeningId))
    .where(
      and(
        eq(screenings.groupId, groupId),
        ne(screenings.status, "CANCELLED"),
        eq(screeningEvents.eventType, "SELECTED"),
        sql`jsonb_typeof(${screeningEvents.payload} -> 'memberDraw') = 'object'`,
      ),
    )
    .orderBy(desc(screeningEvents.createdAt), desc(screeningEvents.id))
    .limit(1);
  const parsed = memberDrawPayloadSchema.safeParse(
    (row?.payload as { memberDraw?: unknown } | undefined)?.memberDraw,
  );
  return parsed.success ? parsed.data.lap : [];
}

/** The member each screening's draw landed on, from its frozen SELECTED event. */
export async function loadScreeningMemberDraws(
  db: Database,
  screeningIds: readonly string[],
): Promise<Map<string, MemberDrawPayload>> {
  const result = new Map<string, MemberDrawPayload>();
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
    const parsed = memberDrawPayloadSchema.safeParse(
      (row.payload as { memberDraw?: unknown } | null)?.memberDraw,
    );
    if (parsed.success) {
      result.set(row.screeningId, parsed.data);
    }
  }
  return result;
}
