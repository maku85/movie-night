import { desc, eq } from "drizzle-orm";
import { movies, profiles, screeningEvents, screenings, selectionRuns } from "@/lib/db/schema";
import { lockGroup, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { nextOccurrence } from "@/lib/scheduling/next-occurrence";
import { nextLap } from "@/lib/selection/member-draw";
import { buildCandidatePool, pickUniform, pickWeighted, totalWeight } from "@/lib/selection/pool";
import { type RandomInt, secureRandomInt } from "@/lib/selection/random";
import { matchesTheme } from "@/lib/selection/theme";
import { applyVariety } from "@/lib/selection/variety";
import type { TmdbClient } from "@/lib/tmdb/types";
import type { Theme } from "@/lib/validation/features";
import { recordAudit } from "./audit-service";
import { type Actor, assertAdmin } from "./authorization";
import { assertEligible, evaluateFromCache, evaluateMovies } from "./eligibility-service";
import { type GroupContext, loadGroupContext } from "./group-context-service";
import { loadAnnouncedMember, loadMemberLap, type MemberDrawPayload } from "./member-draw-service";
import { ensureMovieDetails, type MovieRow } from "./movie-service";
import {
  activeConflict,
  activeScreening,
  assertScheduleDate,
  getScreeningSummary,
  type ScreeningSummary,
} from "./screening-queries";
import { loadActiveTheme } from "./theme-service";
import {
  loadRecentGenres,
  loadVarietyConfig,
  shouldAvoidRepeats,
  type VarietyPayload,
} from "./variety-service";
import { listProposedMovies, loadProposers, type Proposer } from "./watchlist-service";

type Deps = { now?: Date; randomInt?: RandomInt };

export type SelectionOutcome =
  | {
      outcome: "SELECTED";
      screening: ScreeningSummary;
      runId: string;
      /** Posters of the draw's candidates, for the reel animation only; set by `drawMovie`. */
      reel?: { tmdbId: number; posterPath: string }[];
    }
  | { outcome: "SKIPPED"; reason: "NO_ELIGIBLE_CANDIDATES"; runId: string }
  | {
      outcome: "SKIPPED";
      reason: "NO_CANDIDATES_FOR_MEMBER";
      runId: string;
      /** The announced member, who has no movie the draw can pick. */
      member: string;
    }
  | {
      outcome: "SKIPPED";
      reason: "NO_CANDIDATES_FOR_THEME";
      runId: string;
      /** How many movies the draw would have had without the theme. */
      eligibleWithoutTheme: number;
    }
  | {
      outcome: "SKIPPED";
      reason: "NO_CANDIDATES_FOR_PRESENT";
      runId: string;
    }
  | {
      outcome: "SKIPPED";
      reason: "NO_CANDIDATES_FOR_GENRES";
      runId: string;
    };

/** The date the admin gave, else the next occurrence of the group's usual slot, else none. */
function screeningDate(context: GroupContext, requested: Date | undefined, now: Date): Date | null {
  if (requested) {
    return requested;
  }
  return context.screeningSlot
    ? nextOccurrence({ ...context.screeningSlot, timeZone: context.timeZone }, now)
    : null;
}

type NewScreening = {
  actor: Actor;
  movie: MovieRow;
  method: "WEIGHTED" | "UNIFORM" | "ADMIN_CHOICE";
  source: "MANUAL" | "ADMIN";
  scheduledFor: Date | null;
  proposers: Proposer[];
  weight: number | null;
  poolSize: number | null;
  totalWeight: number | null;
  /** The theme the pool was filtered with; null for no theme and for a choice by hand. */
  theme: Theme | null;
  /** What the anti-repetition did; null when it was not used and for a choice by hand. */
  variety: VarietyPayload | null;
  /** The announced member the movie was drawn from; null without one and for a choice by hand. */
  memberDraw: MemberDrawPayload | null;
  now: Date;
};

/** Writes the screening, the run and the event (with the proposers' snapshot) in one go. */
async function recordSelection(
  tx: Database,
  input: NewScreening,
): Promise<Extract<SelectionOutcome, { outcome: "SELECTED" }>> {
  const { actor, movie, now } = input;
  // A second active screening is impossible: the unique index forbids it, and any other writer
  // inserting a screening for this group waits on the group row that this transaction holds locked.
  const [created] = await tx
    .insert(screenings)
    .values({
      groupId: actor.groupId,
      movieId: movie.id,
      status: "SELECTED",
      selectionMethod: input.method,
      selectionSource: input.source,
      selectedAt: now,
      scheduledFor: input.scheduledFor,
      selectedBy: actor.profileId,
    })
    .returning({ id: screenings.id });
  const screeningId = created.id;

  const [run] = await tx
    .insert(selectionRuns)
    .values({
      groupId: actor.groupId,
      triggeredBy: actor.profileId,
      status: "COMPLETED",
      screeningId,
      finishedAt: now,
    })
    .returning({ id: selectionRuns.id });

  await tx.insert(screeningEvents).values({
    screeningId,
    actorProfileId: actor.profileId,
    eventType: "SELECTED",
    previousStatus: null,
    newStatus: "SELECTED",
    // The proposers are frozen here: history must not change when watchlists do.
    payload: {
      method: input.method,
      source: input.source,
      scheduledFor: input.scheduledFor?.toISOString() ?? null,
      weight: input.weight,
      poolSize: input.poolSize,
      totalWeight: input.totalWeight,
      proposers: input.proposers,
      theme: input.theme,
      variety: input.variety,
      memberDraw: input.memberDraw,
    },
    createdAt: now,
  });

  await recordAudit(tx, {
    groupId: actor.groupId,
    actorProfileId: actor.profileId,
    action: input.source === "ADMIN" ? "selection.chosen" : "selection.drawn",
    entityType: "screening",
    entityId: screeningId,
    details: { movieId: movie.id, method: input.method },
  });

  return {
    outcome: "SELECTED",
    screening: await getScreeningSummary(tx, actor.groupId, screeningId),
    runId: run.id,
  };
}

/**
 * Draws the movie of the week with the group's method (weighted or uniform). Availability is
 * refreshed from TMDB first, outside any transaction; inside the transaction the pool is rebuilt
 * from the database under the group lock, so the result reflects the state at the moment of the
 * draw. An empty pool records a skipped run and creates nothing.
 */
export async function drawMovie(
  db: Database,
  client: TmdbClient,
  actor: Actor,
  input: {
    scheduledFor?: Date;
    avoidRepeats?: boolean;
    /** Members away tonight; only valid while no member is announced. */
    absentIds?: readonly string[];
    /** Genres left out tonight; only valid while no theme is announced. */
    excludedGenreIds?: readonly number[];
  } = {},
  { now = new Date(), randomInt = secureRandomInt }: Deps = {},
): Promise<SelectionOutcome> {
  await assertAdmin(db, actor);
  if (input.scheduledFor) {
    assertScheduleDate(input.scheduledFor, now);
  }

  // Cheap refusals first, so TMDB is not called for a draw that cannot happen.
  const before = await loadGroupContext(db, actor.groupId);
  if (before.selectionMethod === "ADMIN_CHOICE") {
    throw new DomainError("DRAW_NOT_ALLOWED", "This group's selection method is admin choice");
  }
  if (input.avoidRepeats === true && before.selectionMethod === "UNIFORM") {
    shouldAvoidRepeats(true, "UNIFORM", null);
  }
  const current = await activeScreening(db, actor.groupId);
  if (current) {
    throw activeConflict(current);
  }

  await evaluateMovies(db, client, before, await listProposedMovies(db, actor.groupId), now);

  const result = await withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertAdmin(tx, actor);

    const context = await loadGroupContext(tx, actor.groupId);
    const method = context.selectionMethod;
    if (method === "ADMIN_CHOICE") {
      throw new DomainError("DRAW_NOT_ALLOWED", "This group's selection method is admin choice");
    }
    const active = await activeScreening(tx, actor.groupId);
    if (active) {
      throw activeConflict(active);
    }

    const theme = await loadActiveTheme(tx, actor.groupId);
    const proposed = await listProposedMovies(tx, actor.groupId);
    const evaluations = await evaluateFromCache(tx, context, proposed, now);
    const proposers = await loadProposers(
      tx,
      actor.groupId,
      proposed.map((movie) => movie.id),
    );
    // Read after the lock, like the theme: announcing or clearing a member cannot slip in between.
    const announced = await loadAnnouncedMember(tx, actor.groupId);
    const absent = new Set(input.absentIds ?? []);
    if (announced !== null && absent.size > 0) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "Absent members cannot be set while a member is announced",
      );
    }
    const excludedGenres = new Set(input.excludedGenreIds ?? []);
    if (theme !== null && excludedGenres.size > 0) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "Excluded genres cannot be set while a theme is announced",
      );
    }
    const hasExcludedGenre = (movieId: string) =>
      proposed.find((m) => m.id === movieId)?.genres.some((g) => excludedGenres.has(g.id)) ?? false;
    const allInputs = proposed.map((movie) => ({
      movieId: movie.id,
      proposerIds: (proposers.get(movie.id) ?? []).map((p) => p.profileId),
      eligible: evaluations.get(movie.id)?.availability === "ELIGIBLE",
    }));
    // A movie only absent members proposed has no proposer left; the weight counts those present.
    const presentInputs = allInputs.map((input) => ({
      ...input,
      proposerIds: input.proposerIds.filter((id) => !absent.has(id)),
    }));
    const poolInputs = presentInputs.map((input) => ({
      ...input,
      eligible: input.eligible && !hasExcludedGenre(input.movieId),
    }));
    const fitsTheme = (movieId: string) => {
      const movie = proposed.find((m) => m.id === movieId);
      return theme === null || (movie !== undefined && matchesTheme(movie, theme));
    };
    const themedPool = buildCandidatePool(
      poolInputs.map((input) => ({
        ...input,
        eligible: input.eligible && fitsTheme(input.movieId),
      })),
      method,
    );
    const proposedByAnnounced = (movieId: string) =>
      (proposers.get(movieId) ?? []).some((p) => p.profileId === announced?.member.id);
    // Inside the announced member's list every movie weighs the same, whatever the method.
    const memberPool = announced
      ? themedPool
          .filter((entry) => proposedByAnnounced(entry.movieId))
          .map((entry) => ({ ...entry, weight: 1 }))
      : themedPool;
    const varietyConfig = await loadVarietyConfig(tx, actor.groupId);
    const avoidRepeats = shouldAvoidRepeats(
      input.avoidRepeats,
      method,
      varietyConfig,
      announced !== null,
    );
    let pool = memberPool;
    let variety: VarietyPayload | null = null;
    if (avoidRepeats && varietyConfig && memberPool.length > 0) {
      const recent = await loadRecentGenres(tx, actor.groupId, varietyConfig.recentCount);
      const result = applyVariety(
        memberPool.map((entry) => ({
          ...entry,
          genreIds: (proposed.find((m) => m.id === entry.movieId)?.genres ?? []).map((g) => g.id),
        })),
        recent.map((genre) => genre.id),
        varietyConfig.factor,
      );
      const namesOf = (ids: readonly number[]) =>
        recent.filter((genre) => ids.includes(genre.id)).map((genre) => genre.name);
      pool = result.pool;
      variety = {
        applied: result.applied,
        recentCount: varietyConfig.recentCount,
        factor: varietyConfig.factor,
        recentGenres: recent.map((genre) => genre.name),
        ignoredGenres: namesOf(result.ignoredGenreIds),
        weights: result.pool.map((entry, index) => ({
          movieId: entry.movieId,
          base: memberPool[index].weight,
          final: entry.weight,
        })),
      };
    }

    if (pool.length === 0) {
      // A movie that is off theme cannot be drawn whatever its availability, so only the ones
      // that fit decide whether the failure is "could not verify" or "nothing available".
      const unverified = proposed.some(
        (movie) =>
          fitsTheme(movie.id) &&
          !hasExcludedGenre(movie.id) &&
          (announced === null || proposedByAnnounced(movie.id)) &&
          poolInputs.find((input) => input.movieId === movie.id)?.proposerIds.length !== 0 &&
          evaluations.get(movie.id)?.availability === "UNKNOWN",
      );
      // The theme left movies, but none of them is on the announced member's list.
      const memberEmptied = announced !== null && themedPool.length > 0;
      const eligibleWithoutTheme = unverified ? 0 : buildCandidatePool(poolInputs, method).length;
      const themeEmptied = eligibleWithoutTheme > 0;
      const presentEmptied =
        !unverified &&
        absent.size > 0 &&
        buildCandidatePool(
          allInputs.map((input) => ({
            ...input,
            eligible:
              input.eligible && !hasExcludedGenre(input.movieId) && fitsTheme(input.movieId),
          })),
          method,
        ).length > 0;
      const genresEmptied =
        !unverified &&
        excludedGenres.size > 0 &&
        buildCandidatePool(
          presentInputs.map((input) => ({
            ...input,
            eligible: input.eligible && fitsTheme(input.movieId),
          })),
          method,
        ).length > 0;
      const reason = unverified
        ? "AVAILABILITY_UNVERIFIED"
        : memberEmptied
          ? "NO_CANDIDATES_FOR_MEMBER"
          : presentEmptied
            ? "NO_CANDIDATES_FOR_PRESENT"
            : genresEmptied
              ? "NO_CANDIDATES_FOR_GENRES"
              : themeEmptied
                ? "NO_CANDIDATES_FOR_THEME"
                : "NO_ELIGIBLE_CANDIDATES";
      const [run] = await tx
        .insert(selectionRuns)
        .values({
          groupId: actor.groupId,
          triggeredBy: actor.profileId,
          status: unverified ? "FAILED" : "SKIPPED",
          reason,
          finishedAt: now,
        })
        .returning({ id: selectionRuns.id });
      return unverified
        ? { kind: "UNVERIFIED" as const, runId: run.id }
        : memberEmptied
          ? { kind: "NO_MEMBER_MATCH" as const, runId: run.id, member: announced.member.name }
          : presentEmptied
            ? { kind: "NO_PRESENT_MATCH" as const, runId: run.id }
            : genresEmptied
              ? { kind: "NO_GENRE_MATCH" as const, runId: run.id }
              : themeEmptied
                ? { kind: "NO_THEME_MATCH" as const, runId: run.id, eligibleWithoutTheme }
                : { kind: "SKIPPED" as const, runId: run.id };
    }

    // The round is read under the same lock, so two draws cannot both advance it from the same state.
    const lap = announced ? await loadMemberLap(tx, actor.groupId) : [];
    const drawn =
      method === "WEIGHTED" ? pickWeighted(pool, randomInt) : pickUniform(pool, randomInt);
    const movie = proposed.find((m) => m.id === drawn.movieId);
    if (!movie) {
      throw new Error("The winner is not among the proposed movies");
    }
    const memberPayload: MemberDrawPayload | null = announced
      ? {
          member: announced.member,
          movies: pool.length,
          round: announced.round,
          excluded: announced.excluded,
          restarted: announced.restarted,
          lap: nextLap(lap, announced.restarted, announced.member.id),
        }
      : null;
    const drawnIds = pool.map((entry) => entry.movieId);
    // The pool is already in memory: no extra query. Fixed order, so the reel is repeatable.
    const reel = drawnIds
      .flatMap((movieId) => {
        const candidate = proposed.find((m) => m.id === movieId);
        return candidate?.posterPath
          ? [{ tmdbId: candidate.tmdbId, posterPath: candidate.posterPath }]
          : [];
      })
      .sort((a, b) => a.tmdbId - b.tmdbId);
    return {
      kind: "SELECTED" as const,
      reel,
      selection: await recordSelection(tx, {
        actor,
        movie,
        method,
        source: "MANUAL",
        scheduledFor: screeningDate(context, input.scheduledFor, now),
        proposers: proposers.get(movie.id) ?? [],
        weight: drawn.weight,
        poolSize: drawnIds.length,
        totalWeight: totalWeight(pool),
        theme,
        variety,
        memberDraw: memberPayload,
        now,
      }),
    };
  });

  if (result.kind === "SELECTED") {
    return { ...result.selection, reel: result.reel };
  }
  if (result.kind === "NO_MEMBER_MATCH") {
    return {
      outcome: "SKIPPED",
      reason: "NO_CANDIDATES_FOR_MEMBER",
      runId: result.runId,
      member: result.member,
    };
  }
  if (result.kind === "NO_PRESENT_MATCH") {
    return { outcome: "SKIPPED", reason: "NO_CANDIDATES_FOR_PRESENT", runId: result.runId };
  }
  if (result.kind === "NO_GENRE_MATCH") {
    return { outcome: "SKIPPED", reason: "NO_CANDIDATES_FOR_GENRES", runId: result.runId };
  }
  if (result.kind === "UNVERIFIED") {
    throw new DomainError(
      "CATALOG_UNAVAILABLE",
      "Availability could not be verified for any proposal",
    );
  }
  if (result.kind === "NO_THEME_MATCH") {
    return {
      outcome: "SKIPPED",
      reason: "NO_CANDIDATES_FOR_THEME",
      runId: result.runId,
      eligibleWithoutTheme: result.eligibleWithoutTheme,
    };
  }
  return { outcome: "SKIPPED", reason: "NO_ELIGIBLE_CANDIDATES", runId: result.runId };
}

/**
 * The admin picks a specific movie, whatever the group's method. It must be eligible (on the
 * group's services, not watched, not the current selection) but does not have to be proposed.
 */
export async function chooseMovie(
  db: Database,
  client: TmdbClient,
  actor: Actor,
  input: { tmdbId: number; scheduledFor?: Date },
  { now = new Date() }: Deps = {},
): Promise<SelectionOutcome> {
  await assertAdmin(db, actor);
  if (input.scheduledFor) {
    assertScheduleDate(input.scheduledFor, now);
  }

  const before = await loadGroupContext(db, actor.groupId);
  const current = await activeScreening(db, actor.groupId);
  if (current) {
    throw activeConflict(current);
  }

  const movie = await ensureMovieDetails(db, client, input.tmdbId, { now });
  assertEligible(
    (await evaluateMovies(db, client, before, [movie], now)).get(movie.id)?.availability,
  );

  return withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertAdmin(tx, actor);

    const context = await loadGroupContext(tx, actor.groupId);
    const active = await activeScreening(tx, actor.groupId);
    if (active) {
      throw activeConflict(active);
    }
    assertEligible(
      (await evaluateFromCache(tx, context, [movie], now)).get(movie.id)?.availability,
    );

    const proposers = (await loadProposers(tx, actor.groupId, [movie.id])).get(movie.id) ?? [];
    return recordSelection(tx, {
      actor,
      movie,
      method: "ADMIN_CHOICE",
      source: "ADMIN",
      scheduledFor: screeningDate(context, input.scheduledFor, now),
      proposers,
      weight: null,
      poolSize: null,
      totalWeight: null,
      theme: null,
      variety: null,
      memberDraw: null,
      now,
    });
  });
}

export type SelectionHistoryItem = {
  runId: string;
  status: "STARTED" | "COMPLETED" | "SKIPPED" | "FAILED";
  reason: string | null;
  createdAt: Date;
  triggeredByName: string | null;
  screening: {
    id: string;
    tmdbId: number;
    title: string;
    status: ScreeningSummary["status"];
    selectionMethod: ScreeningSummary["selectionMethod"];
    selectionSource: ScreeningSummary["selectionSource"];
    scheduledFor: Date | null;
  } | null;
};

/** Every attempt to select a movie, newest first, including the ones that selected nothing. */
export async function listSelectionHistory(
  db: Database,
  actor: Actor,
  { limit = 50 }: { limit?: number } = {},
): Promise<SelectionHistoryItem[]> {
  await assertAdmin(db, actor);
  const rows = await db
    .select({
      runId: selectionRuns.id,
      status: selectionRuns.status,
      reason: selectionRuns.reason,
      createdAt: selectionRuns.createdAt,
      triggeredByName: profiles.displayName,
      screeningId: screenings.id,
      tmdbId: movies.tmdbId,
      title: movies.title,
      screeningStatus: screenings.status,
      selectionMethod: screenings.selectionMethod,
      selectionSource: screenings.selectionSource,
      scheduledFor: screenings.scheduledFor,
    })
    .from(selectionRuns)
    .leftJoin(profiles, eq(profiles.id, selectionRuns.triggeredBy))
    .leftJoin(screenings, eq(screenings.id, selectionRuns.screeningId))
    .leftJoin(movies, eq(movies.id, screenings.movieId))
    .where(eq(selectionRuns.groupId, actor.groupId))
    .orderBy(desc(selectionRuns.createdAt))
    .limit(Math.min(Math.max(limit, 1), 200));

  return rows.map((row) => ({
    runId: row.runId,
    status: row.status,
    reason: row.reason,
    createdAt: row.createdAt,
    triggeredByName: row.triggeredByName,
    screening:
      row.screeningId && row.tmdbId !== null && row.title && row.screeningStatus
        ? {
            id: row.screeningId,
            tmdbId: row.tmdbId,
            title: row.title,
            status: row.screeningStatus,
            selectionMethod: row.selectionMethod ?? "WEIGHTED",
            selectionSource: row.selectionSource ?? "MANUAL",
            scheduledFor: row.scheduledFor,
          }
        : null,
  }));
}
