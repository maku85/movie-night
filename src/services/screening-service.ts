import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { AuditAction } from "@/lib/audit-actions";
import {
  movies,
  profiles,
  screeningAttendance,
  screeningEvents,
  screenings,
} from "@/lib/db/schema";
import { lockGroup, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { memberDrawNote } from "@/lib/selection/member-draw";
import { varietyNote } from "@/lib/selection/variety";
import { wheelNote } from "@/lib/selection/wheel";
import type { Theme } from "@/lib/validation/features";
import { recordAudit } from "./audit-service";
import { type Actor, assertAdmin, assertMember } from "./authorization";
import { readFreshOffers } from "./availability-service";
import { loadGroupContext } from "./group-context-service";
import { loadScreeningMemberDraws, type MemberDrawPayload } from "./member-draw-service";
import {
  ACTIVE_STATUSES,
  assertScheduleDate,
  assertWatchedDate,
  getScreeningSummary,
  loadEventPayloads,
  type ScreeningStatus,
  type ScreeningSummary,
} from "./screening-queries";
import { clearThemeOfWatchedScreening, loadScreeningThemes } from "./theme-service";
import { loadScreeningVariety, type VarietyPayload } from "./variety-service";
import type { Proposer } from "./watchlist-service";
import { loadScreeningWheels, type WheelPayload } from "./wheel-service";

type Options = { now?: Date };

export type ScreeningAction = "POSTPONE" | "WATCH" | "CANCEL";

/** What each action does to a screening's status; terminal statuses accept nothing. */
const TRANSITIONS: Record<
  ScreeningAction,
  { from: readonly ScreeningStatus[]; to: ScreeningStatus }
> = {
  POSTPONE: { from: ACTIVE_STATUSES, to: "POSTPONED" },
  WATCH: { from: ACTIVE_STATUSES, to: "WATCHED" },
  CANCEL: { from: ACTIVE_STATUSES, to: "CANCELLED" },
};

type Change = {
  /** Columns to update. */
  values: Partial<typeof screenings.$inferInsert>;
  eventType: string;
  eventPayload: Record<string, unknown>;
  audit: { action: AuditAction; details: Record<string, unknown> };
};

/**
 * Every change to a screening goes through here: group lock, admin check, a status that allows the
 * action, then the new status, an event and an audit entry together. A screening that was
 * watched or cancelled is closed for good.
 */
async function transition(
  db: Database,
  actor: Actor,
  screeningId: string,
  action: ScreeningAction,
  now: Date,
  plan: (current: typeof screenings.$inferSelect, tx: Database) => Change | Promise<Change>,
): Promise<ScreeningSummary> {
  await assertAdmin(db, actor);
  const { from, to } = TRANSITIONS[action];

  return withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertAdmin(tx, actor);

    const [current] = await tx
      .select()
      .from(screenings)
      .where(and(eq(screenings.id, screeningId), eq(screenings.groupId, actor.groupId)))
      .limit(1);
    if (!current) {
      throw new DomainError("NOT_FOUND", "Screening not found");
    }
    const invalid = () =>
      new DomainError("INVALID_SCREENING_TRANSITION", "The screening is closed", {
        status: current.status,
        action,
      });
    if (!from.includes(current.status)) {
      throw invalid();
    }

    const change = await plan(current, tx);
    // The status in the WHERE clause is a second guard in case anything slips past the lock.
    const [updated] = await tx
      .update(screenings)
      .set({ ...change.values, status: to })
      .where(
        and(
          eq(screenings.id, screeningId),
          eq(screenings.groupId, actor.groupId),
          inArray(screenings.status, [...from]),
        ),
      )
      .returning({ id: screenings.id });
    if (!updated) {
      throw invalid();
    }

    // The answers were for the old date; they are cleared whether or not the feature is on, so
    // that switching it on later does not bring back stale ones.
    const eventPayload =
      action === "POSTPONE"
        ? {
            ...change.eventPayload,
            clearedAttendance: (
              await tx
                .delete(screeningAttendance)
                .where(eq(screeningAttendance.screeningId, screeningId))
                .returning({ id: screeningAttendance.id })
            ).length,
          }
        : change.eventPayload;

    if (action === "WATCH") {
      await clearThemeOfWatchedScreening(tx, actor, screeningId);
    }

    await tx.insert(screeningEvents).values({
      screeningId,
      actorProfileId: actor.profileId,
      eventType: change.eventType,
      previousStatus: current.status,
      newStatus: to,
      payload: eventPayload,
      createdAt: now,
    });
    await recordAudit(tx, {
      groupId: actor.groupId,
      actorProfileId: actor.profileId,
      action: change.audit.action,
      entityType: "screening",
      entityId: screeningId,
      details: { movieId: current.movieId, ...change.audit.details },
    });

    return getScreeningSummary(tx, actor.groupId, screeningId);
  });
}

/**
 * Moves the screening to a new date. The movie stays selected, nothing is drawn again, and the
 * date it was first planned for is kept (only the first postponement sets it).
 */
export async function postponeScreening(
  db: Database,
  actor: Actor,
  screeningId: string,
  input: { scheduledFor: Date; reason?: string },
  { now = new Date() }: Options = {},
): Promise<ScreeningSummary> {
  assertScheduleDate(input.scheduledFor, now);
  return transition(db, actor, screeningId, "POSTPONE", now, (current) => {
    if (current.scheduledFor?.getTime() === input.scheduledFor.getTime()) {
      throw new DomainError("VALIDATION_ERROR", "The new date is the same as the current one");
    }
    const reason = input.reason?.trim() || null;
    return {
      values: {
        scheduledFor: input.scheduledFor,
        originalScheduledFor:
          current.status === "SELECTED" ? current.scheduledFor : current.originalScheduledFor,
      },
      eventType: "POSTPONED",
      eventPayload: {
        previousScheduledFor: current.scheduledFor?.toISOString() ?? null,
        newScheduledFor: input.scheduledFor.toISOString(),
        reason,
      },
      audit: {
        action: "screening.postponed",
        details: {
          from: current.scheduledFor?.toISOString() ?? null,
          to: input.scheduledFor.toISOString(),
        },
      },
    };
  });
}

/** The group watched it. The screening becomes history and the movie is never drawn again. */
/**
 * The date a screening is recorded under when the admin gives none: the scheduled evening once it
 * has passed, otherwise now (a future or missing date, or one too old to be accepted, is not it).
 */
export function defaultWatchedAt(scheduledFor: Date | null, now: Date): Date {
  if (!scheduledFor) {
    return now;
  }
  try {
    assertWatchedDate(scheduledFor, now);
    return scheduledFor;
  } catch {
    return now;
  }
}

export async function markScreeningWatched(
  db: Database,
  actor: Actor,
  screeningId: string,
  input: { watchedAt?: Date } = {},
  { now = new Date() }: Options = {},
): Promise<ScreeningSummary> {
  if (input.watchedAt) {
    assertWatchedDate(input.watchedAt, now);
  }
  return transition(db, actor, screeningId, "WATCH", now, async (current, tx) => {
    // Read from the locked row: the evening that was planned is the evening the film was watched,
    // even when the admin marks it the day after.
    const watchedAt = input.watchedAt ?? defaultWatchedAt(current.scheduledFor, now);
    return {
      values: { watchedAt },
      eventType: "WATCHED",
      eventPayload: {
        watchedAt: watchedAt.toISOString(),
        providers: await providersOffering(tx, actor.groupId, current.movieId, now),
      },
      audit: { action: "screening.watched", details: { watchedAt: watchedAt.toISOString() } },
    };
  });
}

/**
 * The group's providers that offer the movie right now, read from the cache only: the statistics
 * on platforms come from here, and a check that is missing or expired gives an empty list, which
 * the statistics read as "unknown platform". TMDB is never called inside the transaction.
 */
async function providersOffering(
  tx: Database,
  groupId: string,
  movieId: string,
  now: Date,
): Promise<{ id: number; name: string }[]> {
  const context = await loadGroupContext(tx, groupId);
  const offers = (await readFreshOffers(tx, [movieId], context.region, now)).get(movieId) ?? [];
  const offered = new Set(
    offers
      .filter((offer) => context.allowedTypes.includes(offer.monetizationType))
      .map((offer) => offer.providerId),
  );
  return context.providers.filter((provider) => offered.has(provider.id));
}

/**
 * The admin calls the selection off. The movie goes back to the pool (its proposals were never
 * touched) and nothing is drawn automatically. The reason is kept in the event and the audit log.
 */
export async function cancelScreening(
  db: Database,
  actor: Actor,
  screeningId: string,
  input: { reason: string },
  { now = new Date() }: Options = {},
): Promise<ScreeningSummary> {
  const reason = input.reason.trim();
  if (reason === "" || reason.length > 500) {
    throw new DomainError("VALIDATION_ERROR", "A reason of up to 500 characters is required");
  }
  return transition(db, actor, screeningId, "CANCEL", now, () => ({
    values: {},
    eventType: "CANCELLED",
    eventPayload: { reason },
    audit: { action: "screening.cancelled", details: { reason } },
  }));
}

const proposersSchema = z.array(z.object({ profileId: z.string(), displayName: z.string() }));

/** Who proposed each screening's movie when it was selected, from the frozen SELECTED event. */
export async function loadSnapshots(
  db: Database,
  groupId: string,
  screeningIds: readonly string[],
) {
  const snapshots = new Map<string, Proposer[]>();
  if (screeningIds.length === 0) {
    return snapshots;
  }
  const rows = await loadEventPayloads(db, groupId, screeningIds, "SELECTED");
  for (const row of rows) {
    const payload = row.payload as { proposers?: unknown } | null;
    const parsed = proposersSchema.safeParse(payload?.proposers);
    snapshots.set(row.screeningId, parsed.success ? parsed.data : []);
  }
  return snapshots;
}

const movieColumns = {
  tmdbId: movies.tmdbId,
  title: movies.title,
  originalTitle: movies.originalTitle,
  overview: movies.overview,
  fallbackOverview: sql<string | null>`${movies.extras}->>'fallbackOverview'`,
  releaseDate: movies.releaseDate,
  runtimeMinutes: movies.runtimeMinutes,
  posterPath: movies.posterPath,
  backdropPath: movies.backdropPath,
  genres: movies.genres,
};

export type CurrentScreening = Omit<ScreeningSummary, "selectedBy" | "posterPath"> & {
  /** The theme the evening was drawn under, frozen at the draw. */
  theme: Theme | null;
  movie: {
    tmdbId: number;
    title: string;
    originalTitle: string;
    overview: string;
    /** The English plot, when there is no Italian one. */
    fallbackOverview: string | null;
    releaseDate: string | null;
    runtimeMinutes: number | null;
    posterPath: string | null;
    backdropPath: string | null;
    genres: { id: number; name: string }[];
  };
  selectedByName: string | null;
  proposers: Proposer[];
};

/** The movie of the week, or null. Any member can read it. */
export async function getCurrentScreening(
  db: Database,
  actor: Actor,
): Promise<CurrentScreening | null> {
  await assertMember(db, actor);
  const [row] = await db
    .select({
      screening: screenings,
      movie: movieColumns,
      selectedByName: profiles.displayName,
    })
    .from(screenings)
    .innerJoin(movies, eq(movies.id, screenings.movieId))
    .leftJoin(profiles, eq(profiles.id, screenings.selectedBy))
    .where(and(eq(screenings.groupId, actor.groupId), inArray(screenings.status, ACTIVE_STATUSES)))
    .limit(1);
  if (!row) {
    return null;
  }
  const { screening, movie } = row;
  const snapshots = await loadSnapshots(db, actor.groupId, [screening.id]);
  const themes = await loadScreeningThemes(db, actor.groupId, [screening.id]);
  return {
    id: screening.id,
    movieId: screening.movieId,
    tmdbId: movie.tmdbId,
    title: movie.title,
    status: screening.status,
    selectionMethod: screening.selectionMethod,
    selectionSource: screening.selectionSource,
    selectedAt: screening.selectedAt,
    scheduledFor: screening.scheduledFor,
    originalScheduledFor: screening.originalScheduledFor,
    watchedAt: screening.watchedAt,
    movie,
    selectedByName: row.selectedByName,
    proposers: snapshots.get(screening.id) ?? [],
    theme: themes.get(screening.id) ?? null,
  };
}

export type HistoryItem = {
  screeningId: string;
  movie: {
    tmdbId: number;
    title: string;
    releaseDate: string | null;
    runtimeMinutes: number | null;
    posterPath: string | null;
  };
  watchedAt: Date;
  scheduledFor: Date | null;
  selectionMethod: ScreeningSummary["selectionMethod"];
  selectionSource: ScreeningSummary["selectionSource"];
  selectedByName: string | null;
  /** Frozen when the movie was selected: later changes to the lists do not rewrite it. */
  proposers: Proposer[];
  theme: Theme | null;
  /** How the anti-repetition changed this movie's odds, when it did. */
  varietyNote: string | null;
  /** Which genre the genre wheel landed on, when it was used. */
  wheelNote: string | null;
  /** Which member the member draw landed on, when it was used. */
  memberDrawNote: string | null;
};

function memberDrawNoteOf(draw: MemberDrawPayload | undefined): string | null {
  return draw ? memberDrawNote(draw) : null;
}

function wheelNoteOf(wheel: WheelPayload | undefined): string | null {
  return wheel ? wheelNote(wheel) : null;
}

function varietyOf(variety: VarietyPayload | undefined, movieId: string): string | null {
  return variety ? varietyNote(variety, movieId) : null;
}

export type HistoryPage = {
  items: HistoryItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

/** The movies the group watched, newest first. Any member can read it. */
export async function listScreeningHistory(
  db: Database,
  actor: Actor,
  { page = 1, pageSize = 20 }: { page?: number; pageSize?: number } = {},
): Promise<HistoryPage> {
  await assertMember(db, actor);
  const size = Math.min(Math.max(Math.trunc(pageSize), 1), 50);
  const current = Math.max(Math.trunc(page), 1);
  const watched = and(eq(screenings.groupId, actor.groupId), eq(screenings.status, "WATCHED"));

  const [{ total }] = await db.select({ total: count() }).from(screenings).where(watched);
  const rows = await db
    .select({
      screening: screenings,
      movie: movieColumns,
      selectedByName: profiles.displayName,
    })
    .from(screenings)
    .innerJoin(movies, eq(movies.id, screenings.movieId))
    .leftJoin(profiles, eq(profiles.id, screenings.selectedBy))
    .where(watched)
    .orderBy(desc(screenings.watchedAt), desc(screenings.id))
    .limit(size)
    .offset((current - 1) * size);

  const snapshots = await loadSnapshots(
    db,
    actor.groupId,
    rows.map((row) => row.screening.id),
  );
  const themes = await loadScreeningThemes(
    db,
    actor.groupId,
    rows.map((row) => row.screening.id),
  );
  const varieties = await loadScreeningVariety(
    db,
    actor.groupId,
    rows.map((row) => row.screening.id),
  );
  const wheels = await loadScreeningWheels(
    db,
    actor.groupId,
    rows.map((row) => row.screening.id),
  );
  const memberDraws = await loadScreeningMemberDraws(
    db,
    actor.groupId,
    rows.map((row) => row.screening.id),
  );
  return {
    items: rows.flatMap((row): HistoryItem[] =>
      row.screening.watchedAt
        ? [
            {
              screeningId: row.screening.id,
              movie: {
                tmdbId: row.movie.tmdbId,
                title: row.movie.title,
                releaseDate: row.movie.releaseDate,
                runtimeMinutes: row.movie.runtimeMinutes,
                posterPath: row.movie.posterPath,
              },
              watchedAt: row.screening.watchedAt,
              scheduledFor: row.screening.scheduledFor,
              selectionMethod: row.screening.selectionMethod,
              selectionSource: row.screening.selectionSource,
              selectedByName: row.selectedByName,
              proposers: snapshots.get(row.screening.id) ?? [],
              theme: themes.get(row.screening.id) ?? null,
              varietyNote: varietyOf(varieties.get(row.screening.id), row.screening.movieId),
              wheelNote: wheelNoteOf(wheels.get(row.screening.id)),
              memberDrawNote: memberDrawNoteOf(memberDraws.get(row.screening.id)),
            },
          ]
        : [],
    ),
    page: current,
    pageSize: size,
    total,
    totalPages: Math.ceil(total / size),
  };
}
