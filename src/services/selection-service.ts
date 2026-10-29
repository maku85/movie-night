import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import {
  groupSettings,
  movies,
  profiles,
  screeningEvents,
  screenings,
  selectionRuns,
} from "@/lib/db/schema";
import { lockGroup, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { nextOccurrence } from "@/lib/scheduling/next-occurrence";
import { nextLap } from "@/lib/selection/member-draw";
import { buildCandidatePool, pickUniform, pickWeighted, totalWeight } from "@/lib/selection/pool";
import { type RandomInt, secureRandomInt } from "@/lib/selection/random";
import { fitsMaxRuntime, matchesTheme } from "@/lib/selection/theme";
import { applyVariety } from "@/lib/selection/variety";
import type { TmdbClient } from "@/lib/tmdb/types";
import { drawSchema } from "@/lib/validation/api";
import type { Theme } from "@/lib/validation/features";
import { moveEveningAttendance } from "./attendance-service";
import { recordAudit } from "./audit-service";
import { type Actor, assertAdmin } from "./authorization";
import { assertEligible, evaluateFromCache, evaluateMovies } from "./eligibility-service";
import { type GroupContext, loadGroupContext } from "./group-context-service";
import { loadAnnouncedMember, loadMemberLap, type MemberDrawPayload } from "./member-draw-service";
import { ensureMovieDetails, type MovieRow } from "./movie-service";
import { liveAnnouncedDate } from "./screening-date-service";
import {
  activeConflict,
  activeScreening,
  assertScheduleDate,
  getScreeningSummary,
  loadEventPayloads,
  type ScreeningSummary,
} from "./screening-queries";
import { cancelScreening } from "./screening-service";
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
    }
  | {
      outcome: "SKIPPED";
      reason: "NO_CANDIDATES_FOR_RUNTIME";
      runId: string;
    };

/**
 * The date the admin gave, else the one announced for the evening, else the next occurrence of
 * the group's usual slot, else none. Read under the group lock, like the rest of the context.
 */
function screeningDate(context: GroupContext, requested: Date | undefined, now: Date): Date | null {
  if (requested) {
    return requested;
  }
  const announced = liveAnnouncedDate(context.announcedDate, now);
  if (announced) {
    return announced;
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
  /** The options the admin gave the draw; null for a choice by hand. A redraw reuses them. */
  drawOptions: DrawOptions | null;
  /** What the anti-repetition did; null when it was not used and for a choice by hand. */
  variety: VarietyPayload | null;
  /** The announced member the movie was drawn from; null without one and for a choice by hand. */
  memberDraw: MemberDrawPayload | null;
  /** The cancelled screening this one replaces (a redraw); null for an ordinary selection. */
  redrawOf?: string | null;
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
  // The evening now has its screening: the announced date has been used, or replaced by the admin's.
  await tx
    .update(groupSettings)
    .set({ announcedScreeningAt: null })
    .where(eq(groupSettings.groupId, actor.groupId));
  await moveEveningAttendance(tx, actor.groupId, {
    id: screeningId,
    scheduledFor: input.scheduledFor,
  });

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
      drawOptions: input.drawOptions,
      variety: input.variety,
      memberDraw: input.memberDraw,
      redrawOf: input.redrawOf ?? null,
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
    /** Longest runtime in minutes; movies without a known runtime stay out. */
    maxRuntime?: number;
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

  const result = await withTransaction(db, (tx) =>
    drawInTransaction(tx, actor, input, { now, randomInt }),
  );
  return outcomeOf(result);
}

type DrawInput = {
  scheduledFor?: Date;
  avoidRepeats?: boolean;
  absentIds?: readonly string[];
  excludedGenreIds?: readonly number[];
  maxRuntime?: number;
  /** Movies that cannot come out of this draw (the ones just turned down). */
  excludedMovieIds?: readonly string[];
  /** The screening this draw replaces, written on the new one so a chain of redraws can be followed. */
  redrawOf?: string;
};

/**
 * One draw, from lock to record. The caller owns the transaction, so a redraw can cancel the
 * screening it replaces and draw the next one in the same transaction.
 */
async function drawInTransaction(
  tx: Database,
  actor: Actor,
  input: DrawInput,
  { now, randomInt }: { now: Date; randomInt: RandomInt },
) {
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
  const turnedDown = new Set(input.excludedMovieIds ?? []);
  const hasExcludedGenre = (movieId: string) =>
    proposed.find((m) => m.id === movieId)?.genres.some((g) => excludedGenres.has(g.id)) ?? false;
  const fitsRuntime = (movieId: string) => {
    const movie = proposed.find((m) => m.id === movieId);
    return movie !== undefined && fitsMaxRuntime(movie, input.maxRuntime);
  };
  const allInputs = proposed.map((movie) => ({
    movieId: movie.id,
    proposerIds: (proposers.get(movie.id) ?? []).map((p) => p.profileId),
    eligible: evaluations.get(movie.id)?.availability === "ELIGIBLE" && !turnedDown.has(movie.id),
  }));
  // A movie only absent members proposed has no proposer left; the weight counts those present.
  const presentInputs = allInputs.map((input) => ({
    ...input,
    proposerIds: input.proposerIds.filter((id) => !absent.has(id)),
  }));
  const poolInputs = presentInputs.map((input) => ({
    ...input,
    eligible: input.eligible && !hasExcludedGenre(input.movieId) && fitsRuntime(input.movieId),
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
        fitsRuntime(movie.id) &&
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
            input.eligible &&
            !hasExcludedGenre(input.movieId) &&
            fitsRuntime(input.movieId) &&
            fitsTheme(input.movieId),
        })),
        method,
      ).length > 0;
    const genresEmptied =
      !unverified &&
      excludedGenres.size > 0 &&
      buildCandidatePool(
        presentInputs.map((input) => ({
          ...input,
          eligible: input.eligible && fitsRuntime(input.movieId) && fitsTheme(input.movieId),
        })),
        method,
      ).length > 0;
    const runtimeEmptied =
      !unverified &&
      input.maxRuntime !== undefined &&
      buildCandidatePool(
        presentInputs.map((input) => ({
          ...input,
          eligible: input.eligible && !hasExcludedGenre(input.movieId) && fitsTheme(input.movieId),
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
            : runtimeEmptied
              ? "NO_CANDIDATES_FOR_RUNTIME"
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
            : runtimeEmptied
              ? { kind: "NO_RUNTIME_MATCH" as const, runId: run.id }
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
      drawOptions: {
        absentIds: input.absentIds && [...input.absentIds],
        excludedGenreIds: input.excludedGenreIds && [...input.excludedGenreIds],
        maxRuntime: input.maxRuntime,
        avoidRepeats: input.avoidRepeats,
      },
      variety,
      memberDraw: memberPayload,
      redrawOf: input.redrawOf,
      now,
    }),
  };
}

/** What the caller is told about a draw: the movie, or why nothing was drawn. */
function outcomeOf(result: Awaited<ReturnType<typeof drawInTransaction>>): SelectionOutcome {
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
  if (result.kind === "NO_RUNTIME_MATCH") {
    return { outcome: "SKIPPED", reason: "NO_CANDIDATES_FOR_RUNTIME", runId: result.runId };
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

/** What the cancelled screening says in its history when a redraw replaces it. */
const REDRAW_REASON = "Film non gradito: estratto un altro";

/** A chain of redraws is followed at most this far back, to stay bounded. */
const MAX_REDRAWS = 20;

/**
 * The movies already turned down this evening: the one on screen and the ones it replaced, found
 * by following `redrawOf` through the SELECTED events. All of them stay out of the next draw.
 */
async function turnedDownMovieIds(
  tx: Database,
  groupId: string,
  active: { id: string; movieId: string },
): Promise<string[]> {
  const ids = [active.movieId];
  let screeningId = active.id;
  for (let step = 0; step < MAX_REDRAWS; step++) {
    const [event] = await loadEventPayloads(tx, groupId, [screeningId], "SELECTED");
    const previous = z
      .uuid()
      .safeParse((event?.payload as { redrawOf?: unknown } | null)?.redrawOf);
    if (!previous.success) {
      break;
    }
    const [row] = await tx
      .select({ id: screenings.id, movieId: screenings.movieId })
      .from(screenings)
      .where(and(eq(screenings.id, previous.data), eq(screenings.groupId, groupId)))
      .limit(1);
    if (!row) {
      break;
    }
    ids.push(row.movieId);
    screeningId = row.id;
  }
  return ids;
}

/** What a draw's admin chose besides the date: absent members, genres, runtime, anti-repetition. */
const drawOptionsSchema = drawSchema.pick({
  absentIds: true,
  excludedGenreIds: true,
  maxRuntime: true,
  avoidRepeats: true,
});

type DrawOptions = z.infer<typeof drawOptionsSchema>;

/**
 * The options the screening was drawn with, from its frozen SELECTED event; none for a screening
 * recorded before they were saved. An anti-repetition that was asked for becomes the default, so
 * it still applies where it can: the method or the feature may have changed since, and asking for
 * it explicitly would then be refused. One that was turned off stays off.
 */
async function drawnOptions(tx: Database, groupId: string, screeningId: string) {
  const [event] = await loadEventPayloads(tx, groupId, [screeningId], "SELECTED");
  const parsed = drawOptionsSchema.safeParse(
    (event?.payload as { drawOptions?: unknown } | null)?.drawOptions,
  );
  if (!parsed.success) {
    return {};
  }
  const { avoidRepeats, ...filters } = parsed.data;
  return avoidRepeats === false ? { ...filters, avoidRepeats } : filters;
}

/**
 * The movie that came out is not liked: the admin has another one drawn. The screening on screen
 * is cancelled (its movie goes back to the pool, as for any cancellation) and a new one is drawn
 * with the same method, theme, options (absent members, excluded genres, maximum runtime,
 * anti-repetition) and date, leaving out that movie and the ones turned down before it.
 * All in one transaction: if there is nothing else to draw, nothing changes and the movie stays.
 */
export async function redrawMovie(
  db: Database,
  client: TmdbClient,
  actor: Actor,
  screeningId: string,
  { now = new Date(), randomInt = secureRandomInt }: Deps = {},
): Promise<Extract<SelectionOutcome, { outcome: "SELECTED" }>> {
  await assertAdmin(db, actor);
  const before = await loadGroupContext(db, actor.groupId);
  if (before.selectionMethod === "ADMIN_CHOICE") {
    throw new DomainError("DRAW_NOT_ALLOWED", "This group's selection method is admin choice");
  }
  await evaluateMovies(db, client, before, await listProposedMovies(db, actor.groupId), now);

  const result = await withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertAdmin(tx, actor);
    const [current] = await tx
      .select({
        id: screenings.id,
        movieId: screenings.movieId,
        status: screenings.status,
        scheduledFor: screenings.scheduledFor,
      })
      .from(screenings)
      .where(and(eq(screenings.id, screeningId), eq(screenings.groupId, actor.groupId)))
      .limit(1);
    if (!current) {
      throw new DomainError("NOT_FOUND", "Screening not found");
    }
    const turnedDown = await turnedDownMovieIds(tx, actor.groupId, current);
    const options = await drawnOptions(tx, actor.groupId, current.id);
    // Goes through the one place that changes a status; it refuses a screening that is closed.
    await cancelScreening(tx, actor, current.id, { reason: REDRAW_REASON }, { now });
    const drawn = await drawInTransaction(
      tx,
      actor,
      {
        ...options,
        scheduledFor: current.scheduledFor ?? undefined,
        excludedMovieIds: turnedDown,
        redrawOf: current.id,
      },
      { now, randomInt },
    );
    if (drawn.kind !== "SELECTED") {
      throw new DomainError("NO_OTHER_MOVIE", "There is no other movie to draw", {
        reason: drawn.kind,
      });
    }
    return drawn;
  });
  return { ...result.selection, reel: result.reel };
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
      drawOptions: null,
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
