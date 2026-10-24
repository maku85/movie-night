import { and, asc, desc, eq, inArray } from "drizzle-orm";
import {
  movies,
  profiles,
  screeningAttendance,
  screeningRatings,
  screenings,
} from "@/lib/db/schema";
import { lockGroup, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { RATING_COMMENT_MAX } from "@/lib/validation/api";
import { type Actor, assertMember } from "./authorization";
import { assertFeatureEnabled } from "./feature-service";

export type RatingEntry = {
  /** Null only if the profile was deleted; shown as a former member. */
  profileId: string | null;
  displayName: string | null;
  score: number;
  comment: string | null;
  updatedAt: Date;
};

export type ScreeningRatings = {
  screeningId: string;
  entries: RatingEntry[];
  /** Average of the scores, or null with no votes. */
  average: number | null;
  mine: { score: number; comment: string | null } | null;
  /** Whether the viewer was there, which is what allows a vote. */
  viewerAttended: boolean;
};

/**
 * Records the signed-in member's vote on a watched screening, replacing the earlier one. Only
 * someone who was there can vote: the attendance is read under the group lock, the same lock that
 * correcting an attendance takes, so a vote cannot outlive the answer that allowed it.
 */
export async function setRating(
  db: Database,
  actor: Actor,
  screeningId: string,
  input: { score: number; comment?: string | null },
): Promise<{ score: number; comment: string | null }> {
  await assertMember(db, actor);
  const comment = input.comment?.trim() || null;
  if (!Number.isInteger(input.score) || input.score < 1 || input.score > 5) {
    throw new DomainError("VALIDATION_ERROR", "The score is a whole number from 1 to 5");
  }
  if (comment !== null && comment.length > RATING_COMMENT_MAX) {
    throw new DomainError(
      "VALIDATION_ERROR",
      `The comment is up to ${RATING_COMMENT_MAX} characters`,
    );
  }

  return withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertMember(tx, actor);
    await assertFeatureEnabled(tx, actor.groupId, "RATINGS");

    const [screening] = await tx
      .select({ status: screenings.status })
      .from(screenings)
      .where(and(eq(screenings.id, screeningId), eq(screenings.groupId, actor.groupId)))
      .limit(1);
    if (!screening) {
      throw new DomainError("NOT_FOUND", "Screening not found");
    }
    if (screening.status !== "WATCHED") {
      throw new DomainError("SCREENING_NOT_WATCHED", "Only a watched screening can be rated", {
        status: screening.status,
      });
    }
    const [attended] = await tx
      .select({ id: screeningAttendance.id })
      .from(screeningAttendance)
      .where(
        and(
          eq(screeningAttendance.screeningId, screeningId),
          eq(screeningAttendance.profileId, actor.profileId),
          eq(screeningAttendance.status, "YES"),
        ),
      )
      .limit(1);
    if (!attended) {
      throw new DomainError("NOT_ATTENDED", "Only who was there can vote");
    }

    await tx
      .insert(screeningRatings)
      .values({ screeningId, profileId: actor.profileId, score: input.score, comment })
      .onConflictDoUpdate({
        target: [screeningRatings.screeningId, screeningRatings.profileId],
        set: { score: input.score, comment },
      });
    return { score: input.score, comment };
  });
}

/** The votes for a set of screenings, by name, with the viewer's own. Any member can read them. */
export async function getRatings(
  db: Database,
  actor: Actor,
  screeningIds: readonly string[],
): Promise<Map<string, ScreeningRatings>> {
  await assertMember(db, actor);
  await assertFeatureEnabled(db, actor.groupId, "RATINGS");

  const result = new Map<string, ScreeningRatings>();
  if (screeningIds.length === 0) {
    return result;
  }
  for (const screeningId of screeningIds) {
    result.set(screeningId, {
      screeningId,
      entries: [],
      average: null,
      mine: null,
      viewerAttended: false,
    });
  }

  const rows = await db
    .select({
      screeningId: screeningRatings.screeningId,
      profileId: screeningRatings.profileId,
      displayName: profiles.displayName,
      score: screeningRatings.score,
      comment: screeningRatings.comment,
      updatedAt: screeningRatings.updatedAt,
    })
    .from(screeningRatings)
    .innerJoin(screenings, eq(screenings.id, screeningRatings.screeningId))
    .leftJoin(profiles, eq(profiles.id, screeningRatings.profileId))
    .where(
      and(
        inArray(screeningRatings.screeningId, [...screeningIds]),
        eq(screenings.groupId, actor.groupId),
      ),
    )
    .orderBy(asc(screeningRatings.createdAt), asc(screeningRatings.id));
  for (const row of rows) {
    const entry = result.get(row.screeningId);
    if (!entry) continue;
    entry.entries.push({
      profileId: row.profileId,
      displayName: row.displayName,
      score: row.score,
      comment: row.comment,
      updatedAt: row.updatedAt,
    });
    if (row.profileId === actor.profileId) {
      entry.mine = { score: row.score, comment: row.comment };
    }
  }
  for (const entry of result.values()) {
    if (entry.entries.length > 0) {
      const total = entry.entries.reduce((sum, vote) => sum + vote.score, 0);
      entry.average = total / entry.entries.length;
    }
  }

  const attended = await db
    .select({ screeningId: screeningAttendance.screeningId })
    .from(screeningAttendance)
    .where(
      and(
        inArray(screeningAttendance.screeningId, [...screeningIds]),
        eq(screeningAttendance.profileId, actor.profileId),
        eq(screeningAttendance.status, "YES"),
      ),
    );
  for (const { screeningId } of attended) {
    const entry = result.get(screeningId);
    if (entry) entry.viewerAttended = true;
  }
  return result;
}

/** How long after a screening the Home page still asks for a vote. */
export const VOTE_PROMPT_DAYS = 3;

export type VotePrompt = { screeningId: string; title: string };

/**
 * The film to ask the viewer about on the Home page: the latest watched screening, if it was
 * watched within the last few days, the viewer was there and has not voted yet. Null otherwise.
 */
export async function getVotePrompt(
  db: Database,
  actor: Actor,
  { now = new Date() }: { now?: Date } = {},
): Promise<VotePrompt | null> {
  await assertMember(db, actor);
  await assertFeatureEnabled(db, actor.groupId, "RATINGS");

  const [latest] = await db
    .select({ id: screenings.id, title: movies.title, watchedAt: screenings.watchedAt })
    .from(screenings)
    .innerJoin(movies, eq(movies.id, screenings.movieId))
    .where(and(eq(screenings.groupId, actor.groupId), eq(screenings.status, "WATCHED")))
    .orderBy(desc(screenings.watchedAt))
    .limit(1);
  if (!latest?.watchedAt) {
    return null;
  }
  const age = now.getTime() - latest.watchedAt.getTime();
  if (age > VOTE_PROMPT_DAYS * 24 * 60 * 60 * 1000) {
    return null;
  }

  const [attended] = await db
    .select({ id: screeningAttendance.screeningId })
    .from(screeningAttendance)
    .where(
      and(
        eq(screeningAttendance.screeningId, latest.id),
        eq(screeningAttendance.profileId, actor.profileId),
        eq(screeningAttendance.status, "YES"),
      ),
    )
    .limit(1);
  if (!attended) {
    return null;
  }
  const [voted] = await db
    .select({ id: screeningRatings.screeningId })
    .from(screeningRatings)
    .where(
      and(
        eq(screeningRatings.screeningId, latest.id),
        eq(screeningRatings.profileId, actor.profileId),
      ),
    )
    .limit(1);
  return voted ? null : { screeningId: latest.id, title: latest.title };
}
