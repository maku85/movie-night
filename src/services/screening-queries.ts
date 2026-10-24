import { and, eq, inArray } from "drizzle-orm";
import { movies, screeningEvents, screenings } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";

/** A screening is active from the moment it is selected until it is watched or cancelled. */
export const ACTIVE_STATUSES = ["SELECTED", "POSTPONED"] as const;

const PAST_TOLERANCE_MS = 5 * 60 * 1000;
const MAX_DAYS_AHEAD = 400;
const DAY_MS = 24 * 60 * 60 * 1000;

export type ScreeningStatus = "SELECTED" | "POSTPONED" | "WATCHED" | "CANCELLED";

export type ScreeningSummary = {
  id: string;
  movieId: string;
  tmdbId: number;
  title: string;
  posterPath: string | null;
  status: ScreeningStatus;
  selectionMethod: "WEIGHTED" | "UNIFORM" | "ADMIN_CHOICE";
  selectionSource: "MANUAL" | "ADMIN";
  selectedAt: Date;
  scheduledFor: Date | null;
  /** The date at selection time, kept when the screening is postponed. */
  originalScheduledFor: Date | null;
  watchedAt: Date | null;
  selectedBy: string | null;
};

export const summaryColumns = {
  id: screenings.id,
  movieId: screenings.movieId,
  tmdbId: movies.tmdbId,
  title: movies.title,
  posterPath: movies.posterPath,
  status: screenings.status,
  selectionMethod: screenings.selectionMethod,
  selectionSource: screenings.selectionSource,
  selectedAt: screenings.selectedAt,
  scheduledFor: screenings.scheduledFor,
  originalScheduledFor: screenings.originalScheduledFor,
  watchedAt: screenings.watchedAt,
  selectedBy: screenings.selectedBy,
};

export async function activeScreening(
  db: Database,
  groupId: string,
): Promise<ScreeningSummary | null> {
  const [row] = await db
    .select(summaryColumns)
    .from(screenings)
    .innerJoin(movies, eq(movies.id, screenings.movieId))
    .where(and(eq(screenings.groupId, groupId), inArray(screenings.status, ACTIVE_STATUSES)))
    .limit(1);
  return row ?? null;
}

export async function getScreeningSummary(
  db: Database,
  groupId: string,
  screeningId: string,
): Promise<ScreeningSummary> {
  const [row] = await db
    .select(summaryColumns)
    .from(screenings)
    .innerJoin(movies, eq(movies.id, screenings.movieId))
    .where(and(eq(screenings.id, screeningId), eq(screenings.groupId, groupId)));
  if (!row) {
    throw new DomainError("NOT_FOUND", "Screening not found");
  }
  return row;
}

/** The 409 for "there is already a current screening", carrying that screening. */
export function activeConflict(screening: ScreeningSummary): DomainError {
  return new DomainError("SCREENING_ACTIVE", "A screening is already selected", { screening });
}

/** A planned date must be within the next year (a few minutes in the past are forgiven). */
export function assertScheduleDate(date: Date, now: Date): void {
  const tooEarly = date.getTime() < now.getTime() - PAST_TOLERANCE_MS;
  const tooLate = date.getTime() > now.getTime() + MAX_DAYS_AHEAD * DAY_MS;
  if (Number.isNaN(date.getTime()) || tooEarly || tooLate) {
    throw new DomainError("VALIDATION_ERROR", "The date must be within the next year");
  }
}

/** A "watched on" date cannot be in the future or more than a year back. */
export function assertWatchedDate(date: Date, now: Date): void {
  const future = date.getTime() > now.getTime() + PAST_TOLERANCE_MS;
  const tooOld = date.getTime() < now.getTime() - MAX_DAYS_AHEAD * DAY_MS;
  if (Number.isNaN(date.getTime()) || future || tooOld) {
    throw new DomainError("VALIDATION_ERROR", "The watched date cannot be in the future");
  }
}

/**
 * The payload of one event type for each of the group's screenings among `screeningIds`. Ids of
 * another group's screenings are ignored, so a caller cannot read their events by naming them.
 */
export async function loadEventPayloads(
  db: Database,
  groupId: string,
  screeningIds: readonly string[],
  eventType: string,
): Promise<{ screeningId: string; payload: unknown }[]> {
  if (screeningIds.length === 0) {
    return [];
  }
  return db
    .select({ screeningId: screeningEvents.screeningId, payload: screeningEvents.payload })
    .from(screeningEvents)
    .innerJoin(screenings, eq(screenings.id, screeningEvents.screeningId))
    .where(
      and(
        inArray(screeningEvents.screeningId, [...screeningIds]),
        eq(screeningEvents.eventType, eventType),
        eq(screenings.groupId, groupId),
      ),
    );
}
