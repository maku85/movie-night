import { and, desc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { groupFeatures, memberships, profiles, screeningEvents, screenings } from "@/lib/db/schema";
import { lockGroup, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { type MemberDraw, pickDrawMember } from "@/lib/selection/member-draw";
import { type RandomInt, secureRandomInt } from "@/lib/selection/random";
import { announcedMemberSchema } from "@/lib/validation/features";
import { recordAudit } from "./audit-service";
import { type Actor, assertAdmin, assertMember } from "./authorization";
import { assertFeatureEnabled } from "./feature-service";
import { activeScreening, loadEventPayloads } from "./screening-queries";

const memberRefSchema = z.object({ id: z.string(), name: z.string() });

/** What the SELECTED event freezes about the member the evening was drawn from. */
const memberDrawPayloadSchema = z.object({
  member: memberRefSchema,
  /** Movies the member had in the draw of the movie. */
  movies: z.number(),
  round: z.array(memberRefSchema),
  excluded: z.array(z.string()).default([]),
  restarted: z.boolean(),
  /** Everyone drawn in the current round once this evening is chosen. */
  lap: z.array(z.string()),
});

export type MemberDrawPayload = z.infer<typeof memberDrawPayloadSchema>;

export type AnnouncedMember = z.infer<typeof announcedMemberSchema>;

/**
 * The member announced for the next evening, or null: none announced, or the feature is off. One
 * left over from before the feature was switched off is ignored, not deleted.
 */
export async function loadAnnouncedMember(
  db: Database,
  groupId: string,
): Promise<AnnouncedMember | null> {
  const [row] = await db
    .select({ enabled: groupFeatures.enabled, config: groupFeatures.config })
    .from(groupFeatures)
    .where(and(eq(groupFeatures.groupId, groupId), eq(groupFeatures.feature, "MEMBER_DRAW")))
    .limit(1);
  if (!row?.enabled) {
    return null;
  }
  const parsed = announcedMemberSchema.safeParse(
    (row.config as { nextMember?: unknown } | null)?.nextMember,
  );
  return parsed.success ? parsed.data : null;
}

/** Any member can read who was drawn. */
export async function getNextMember(db: Database, actor: Actor): Promise<AnnouncedMember | null> {
  await assertMember(db, actor);
  return loadAnnouncedMember(db, actor.groupId);
}

export type MemberDrawOutcome = MemberDraw & { announced: AnnouncedMember };

/**
 * Draws the member whose list the next evening will be chosen from, and announces them to the
 * group so they can get their list ready. Everyone in the group is in unless the admin takes
 * them out (`excludedIds`); nobody comes out twice until everyone has. The movie is drawn later,
 * by `drawMovie`, among the movies this member proposed.
 */
export async function drawMember(
  db: Database,
  actor: Actor,
  input: { excludedIds?: readonly string[] } = {},
  { randomInt = secureRandomInt }: { randomInt?: RandomInt } = {},
): Promise<MemberDrawOutcome> {
  await assertAdmin(db, actor);

  return withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertAdmin(tx, actor);
    await assertFeatureEnabled(tx, actor.groupId, "MEMBER_DRAW");
    if (await activeScreening(tx, actor.groupId)) {
      throw new DomainError("MEMBER_DRAW_LOCKED", "A screening is active");
    }
    const members = await tx
      .select({ id: profiles.id, name: profiles.displayName })
      .from(memberships)
      .innerJoin(profiles, eq(profiles.id, memberships.profileId))
      .where(eq(memberships.groupId, actor.groupId));
    const excludedIds = [...new Set(input.excludedIds ?? [])];
    if (excludedIds.some((id) => !members.some((member) => member.id === id))) {
      throw new DomainError("VALIDATION_ERROR", "Unknown member");
    }
    if (members.every((member) => excludedIds.includes(member.id))) {
      throw new DomainError("VALIDATION_ERROR", "Everyone is taken out of the draw");
    }
    const draw = pickDrawMember(
      members,
      await loadMemberLap(tx, actor.groupId),
      excludedIds,
      randomInt,
    );
    const announced: AnnouncedMember = {
      member: draw.member,
      round: draw.wheel,
      excluded: draw.excluded.map((member) => member.name),
      restarted: draw.restarted,
    };
    await tx
      .update(groupFeatures)
      .set({ config: { nextMember: announced }, updatedBy: actor.profileId })
      .where(
        and(eq(groupFeatures.groupId, actor.groupId), eq(groupFeatures.feature, "MEMBER_DRAW")),
      );
    await recordAudit(tx, {
      groupId: actor.groupId,
      actorProfileId: actor.profileId,
      action: "member_draw.announced",
      entityType: "group_feature",
      details: {
        feature: "MEMBER_DRAW",
        member: draw.member.name,
        excludedMembers: announced.excluded,
        restarted: draw.restarted,
      },
    });
    return { ...draw, announced };
  });
}

/** Removes the announced member. Nothing to remove is not an error. */
export async function clearMember(db: Database, actor: Actor): Promise<void> {
  await assertAdmin(db, actor);
  await withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertAdmin(tx, actor);
    await assertFeatureEnabled(tx, actor.groupId, "MEMBER_DRAW");
    if (await activeScreening(tx, actor.groupId)) {
      throw new DomainError("MEMBER_DRAW_LOCKED", "A screening is active");
    }
    await removeMember(tx, actor, "ADMIN");
  });
}

async function removeMember(tx: Database, actor: Actor, reason: "ADMIN" | "WATCHED") {
  const [row] = await tx
    .select({ config: groupFeatures.config })
    .from(groupFeatures)
    .where(and(eq(groupFeatures.groupId, actor.groupId), eq(groupFeatures.feature, "MEMBER_DRAW")))
    .limit(1);
  if (!row || (row.config as { nextMember?: unknown } | null)?.nextMember === undefined) {
    return;
  }
  await tx
    .update(groupFeatures)
    .set({ config: {}, updatedBy: actor.profileId })
    .where(and(eq(groupFeatures.groupId, actor.groupId), eq(groupFeatures.feature, "MEMBER_DRAW")));
  await recordAudit(tx, {
    groupId: actor.groupId,
    actorProfileId: actor.profileId,
    action: "member_draw.cleared",
    entityType: "group_feature",
    details: { feature: "MEMBER_DRAW", reason },
  });
}

/**
 * Called by `transition()` inside its transaction when a screening is watched: if that evening
 * was drawn from an announced member, the announcement is used up. A cancelled or postponed
 * evening leaves it, like the theme.
 */
export async function clearMemberOfWatchedScreening(
  tx: Database,
  actor: Actor,
  screeningId: string,
): Promise<void> {
  if ((await loadScreeningMemberDraws(tx, actor.groupId, [screeningId])).has(screeningId)) {
    await removeMember(tx, actor, "WATCHED");
  }
}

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
  groupId: string,
  screeningIds: readonly string[],
): Promise<Map<string, MemberDrawPayload>> {
  const result = new Map<string, MemberDrawPayload>();
  if (screeningIds.length === 0) {
    return result;
  }
  const rows = await loadEventPayloads(db, groupId, screeningIds, "SELECTED");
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
