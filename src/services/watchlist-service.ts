import { and, desc, eq, inArray } from "drizzle-orm";
import { memberships, movies, profiles, watchlistEntries } from "@/lib/db/schema";
import { lockGroup, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { visibleProposers } from "@/lib/proposers";
import type { Availability } from "@/lib/tmdb/eligibility";
import { type Offer, type TmdbClient, TmdbError } from "@/lib/tmdb/types";
import {
  WATCHLIST_FILE_FORMAT,
  WATCHLIST_FILE_VERSION,
  type WatchlistFile,
} from "@/lib/validation/watchlist-file";
import { type Actor, assertMember } from "./authorization";
import { assertEligible, evaluateMovies, loadMovieStates } from "./eligibility-service";
import { isFeatureEnabled } from "./feature-service";
import { loadGroupContext } from "./group-context-service";
import { ensureMovieDetails, type MovieRow } from "./movie-service";

type Options = { now?: Date };

export type Proposer = {
  profileId: string;
  displayName: string;
  avatarColor?: string | null;
  avatarCreature?: string | null;
};

export type WatchlistItem = {
  movie: MovieRow;
  availability: Availability;
  /** The offers that make the movie eligible for this group. */
  offers: Offer[];
  /** Who proposed it: distinct current members, only the viewer when proposals are anonymous. */
  proposers: Proposer[];
  /** Proposers not named because proposals are anonymous. */
  hiddenProposers: number;
};

export type CandidateItem = WatchlistItem & {
  /** Number of distinct proposers: the movie's weight in a weighted draw. */
  weight: number;
};

/** Who proposed each movie. Entries only exist for current members (database foreign key). */
export async function loadProposers(
  db: Database,
  groupId: string,
  movieIds: readonly string[],
): Promise<Map<string, Proposer[]>> {
  const byMovie = new Map<string, Proposer[]>();
  if (movieIds.length === 0) {
    return byMovie;
  }
  const rows = await db
    .select({
      movieId: watchlistEntries.movieId,
      profileId: profiles.id,
      displayName: profiles.displayName,
      avatarColor: profiles.avatarColor,
      avatarCreature: profiles.avatarCreature,
    })
    .from(watchlistEntries)
    .innerJoin(profiles, eq(profiles.id, watchlistEntries.profileId))
    .where(
      and(eq(watchlistEntries.groupId, groupId), inArray(watchlistEntries.movieId, [...movieIds])),
    )
    .orderBy(profiles.displayName, profiles.id);
  for (const row of rows) {
    const list = byMovie.get(row.movieId) ?? [];
    list.push({
      profileId: row.profileId,
      displayName: row.displayName,
      avatarColor: row.avatarColor,
      avatarCreature: row.avatarCreature,
    });
    byMovie.set(row.movieId, list);
  }
  return byMovie;
}

/**
 * Proposes a movie for the draw. The movie must be eligible right now, and the check is repeated
 * under the group lock so it cannot be proposed while a selection is being made.
 * Proposing the same movie twice is harmless: there is still one entry.
 */
export async function addToWatchlist(
  db: Database,
  client: TmdbClient,
  actor: Actor,
  tmdbId: number,
  { now = new Date() }: Options = {},
): Promise<{ movieId: string; created: boolean }> {
  await assertMember(db, actor);

  const movie = await ensureMovieDetails(db, client, tmdbId, { now });
  const context = await loadGroupContext(db, actor.groupId);
  const evaluation = (await evaluateMovies(db, client, context, [movie], now)).get(movie.id);

  assertEligible(evaluation?.availability);

  return withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertMember(tx, actor);

    const states = await loadMovieStates(tx, actor.groupId, [movie.id]);
    assertEligible(
      states.watched.has(movie.id)
        ? "WATCHED"
        : states.active.has(movie.id)
          ? "ACTIVE"
          : "ELIGIBLE",
    );

    const [created] = await tx
      .insert(watchlistEntries)
      .values({ groupId: actor.groupId, profileId: actor.profileId, movieId: movie.id })
      .onConflictDoNothing()
      .returning({ id: watchlistEntries.id });
    return { movieId: movie.id, created: Boolean(created) };
  });
}

/** Removes the caller's own proposal. There is no way to name another member's entry. */
export async function removeFromWatchlist(
  db: Database,
  actor: Actor,
  movieId: string,
): Promise<{ removed: boolean }> {
  await assertMember(db, actor);
  const removed = await db
    .delete(watchlistEntries)
    .where(
      and(
        eq(watchlistEntries.groupId, actor.groupId),
        eq(watchlistEntries.profileId, actor.profileId),
        eq(watchlistEntries.movieId, movieId),
      ),
    )
    .returning({ id: watchlistEntries.id });
  return { removed: removed.length > 0 };
}

/** The caller's own proposals as a file they can keep and import again, in this or another group. */
export async function exportMyWatchlist(
  db: Database,
  actor: Actor,
  { now = new Date() }: Options = {},
): Promise<WatchlistFile> {
  await assertMember(db, actor);
  const rows = await proposedMovies(db, actor.groupId, actor.profileId);
  return {
    format: WATCHLIST_FILE_FORMAT,
    version: WATCHLIST_FILE_VERSION,
    exportedAt: now.toISOString(),
    movies: rows.map((movie) => ({
      tmdbId: movie.tmdbId,
      title: movie.title,
      year: movie.releaseDate ? Number(movie.releaseDate.slice(0, 4)) : null,
    })),
  };
}

export type ImportStatus =
  /** Proposed now. */
  | "ADDED"
  /** Already in the caller's list. */
  | "ALREADY"
  /** Cannot be proposed: watched, current selection or not on the group's services. */
  | "SKIPPED"
  /** TMDB could not answer, or does not know the movie. */
  | "FAILED";

export type ImportResult = { tmdbId: number; status: ImportStatus };

/**
 * Proposes each movie of an imported file, one after the other (every proposal ends with its own
 * group-lock transaction). Each goes through `addToWatchlist`, so an imported movie is held to the
 * same eligibility rules as one proposed by hand; one that fails does not stop the others.
 */
export async function importWatchlist(
  db: Database,
  client: TmdbClient,
  actor: Actor,
  tmdbIds: readonly number[],
  { now = new Date() }: Options = {},
): Promise<ImportResult[]> {
  await assertMember(db, actor);
  const results: ImportResult[] = [];
  for (const tmdbId of new Set(tmdbIds)) {
    try {
      const { created } = await addToWatchlist(db, client, actor, tmdbId, { now });
      results.push({ tmdbId, status: created ? "ADDED" : "ALREADY" });
    } catch (error) {
      if (error instanceof TmdbError) {
        results.push({ tmdbId, status: "FAILED" });
      } else if (error instanceof DomainError) {
        const skipped =
          error.code === "MOVIE_NOT_AVAILABLE" ||
          error.code === "MOVIE_ALREADY_WATCHED" ||
          error.code === "MOVIE_ALREADY_SELECTED";
        if (!skipped && error.code !== "CATALOG_UNAVAILABLE" && error.code !== "NOT_FOUND") {
          throw error;
        }
        results.push({ tmdbId, status: skipped ? "SKIPPED" : "FAILED" });
      } else {
        throw error;
      }
    }
  }
  return results;
}

/** Turns proposals into list items, dropping movies the group already watched. */
async function buildItems(
  db: Database,
  client: TmdbClient,
  actor: Actor,
  rows: readonly MovieRow[],
  now: Date,
  { revealProposers = false }: { revealProposers?: boolean } = {},
): Promise<WatchlistItem[]> {
  const context = await loadGroupContext(db, actor.groupId);
  const [evaluations, proposers, anonymous] = await Promise.all([
    evaluateMovies(db, client, context, rows, now),
    loadProposers(
      db,
      actor.groupId,
      rows.map((row) => row.id),
    ),
    isFeatureEnabled(db, actor.groupId, "ANONYMOUS_PROPOSALS"),
  ]);
  return rows.flatMap((movie): WatchlistItem[] => {
    const evaluation = evaluations.get(movie.id);
    if (!evaluation || evaluation.availability === "WATCHED") {
      return [];
    }
    return [
      {
        movie,
        availability: evaluation.availability,
        offers: evaluation.matchingOffers,
        ...visibleProposers(proposers.get(movie.id) ?? [], {
          anonymous: anonymous && !revealProposers,
          viewerProfileId: actor.profileId,
          availability: evaluation.availability,
        }),
      },
    ];
  });
}

async function proposedMovies(db: Database, groupId: string, profileId: string) {
  const rows = await db
    .select({ movie: movies })
    .from(watchlistEntries)
    .innerJoin(movies, eq(movies.id, watchlistEntries.movieId))
    .where(and(eq(watchlistEntries.groupId, groupId), eq(watchlistEntries.profileId, profileId)))
    .orderBy(desc(watchlistEntries.createdAt), movies.title);
  return rows.map((row) => row.movie);
}

export async function getMyWatchlist(
  db: Database,
  client: TmdbClient,
  actor: Actor,
  { now = new Date() }: Options = {},
): Promise<WatchlistItem[]> {
  await assertMember(db, actor);
  return buildItems(
    db,
    client,
    actor,
    await proposedMovies(db, actor.groupId, actor.profileId),
    now,
  );
}

/**
 * Any member can read another member's proposals, unless proposals are anonymous: then only an
 * admin can (AN-1).
 */
export async function getMemberWatchlist(
  db: Database,
  client: TmdbClient,
  actor: Actor,
  memberProfileId: string,
  { now = new Date() }: Options = {},
): Promise<{ member: Proposer; items: WatchlistItem[] }> {
  const role = await assertMember(db, actor);
  const revealProposers = role === "ADMIN";
  if (
    memberProfileId !== actor.profileId &&
    !revealProposers &&
    (await isFeatureEnabled(db, actor.groupId, "ANONYMOUS_PROPOSALS"))
  ) {
    throw new DomainError("FORBIDDEN", "Proposals are anonymous in this group");
  }
  const [member] = await db
    .select({ profileId: profiles.id, displayName: profiles.displayName })
    .from(memberships)
    .innerJoin(profiles, eq(profiles.id, memberships.profileId))
    .where(and(eq(memberships.groupId, actor.groupId), eq(memberships.profileId, memberProfileId)))
    .limit(1);
  if (!member) {
    throw new DomainError("NOT_FOUND", "Member not found");
  }
  const rows = await proposedMovies(db, actor.groupId, memberProfileId);
  return { member, items: await buildItems(db, client, actor, rows, now, { revealProposers }) };
}

/** Every movie someone in the group proposed, once. */
export async function listProposedMovies(db: Database, groupId: string): Promise<MovieRow[]> {
  const rows = await db
    .selectDistinct({ movie: movies })
    .from(watchlistEntries)
    .innerJoin(movies, eq(movies.id, watchlistEntries.movieId))
    .where(eq(watchlistEntries.groupId, groupId));
  return rows.map((row) => row.movie);
}

/**
 * How many movies each list shows, for the tabs of the Lists page. Counts the same movies the lists
 * show (watched ones are dropped) without asking TMDB, so the tabs do not wait for availability.
 */
export async function getWatchlistCounts(
  db: Database,
  actor: Actor,
): Promise<{ mine: number; shared: number | null }> {
  const role = await assertMember(db, actor);
  const mine = await proposedMovies(db, actor.groupId, actor.profileId);
  // With anonymous proposals members have no shared list to count, and the count would give it away.
  const anonymous =
    role !== "ADMIN" && (await isFeatureEnabled(db, actor.groupId, "ANONYMOUS_PROPOSALS"));
  const shared = anonymous ? [] : await listProposedMovies(db, actor.groupId);
  const { watched } = await loadMovieStates(
    db,
    actor.groupId,
    [...mine, ...shared].map((movie) => movie.id),
  );
  const unwatched = (rows: readonly MovieRow[]) =>
    rows.filter((movie) => !watched.has(movie.id)).length;
  return { mine: unwatched(mine), shared: anonymous ? null : unwatched(shared) };
}

/**
 * The movies the draw can pick from, with who proposed each. Movies that are proposed but cannot
 * be picked right now (not on the group's services, availability unknown, current selection) are
 * listed apart, so nobody wonders where a proposal went.
 */
export async function getSharedPool(
  db: Database,
  client: TmdbClient,
  actor: Actor,
  { now = new Date() }: Options = {},
): Promise<{ candidates: CandidateItem[]; excluded: WatchlistItem[] }> {
  const role = await assertMember(db, actor);
  const revealProposers = role === "ADMIN";
  if (!revealProposers && (await isFeatureEnabled(db, actor.groupId, "ANONYMOUS_PROPOSALS"))) {
    throw new DomainError("FORBIDDEN", "The shared list is not available: proposals are anonymous");
  }

  const rows = await db
    .selectDistinct({ movie: movies })
    .from(watchlistEntries)
    .innerJoin(movies, eq(movies.id, watchlistEntries.movieId))
    .where(eq(watchlistEntries.groupId, actor.groupId));
  const items = await buildItems(
    db,
    client,
    actor,
    rows.map((row) => row.movie),
    now,
    { revealProposers },
  );

  const candidates = items
    .filter((item) => item.availability === "ELIGIBLE")
    .map((item) => ({ ...item, weight: item.proposers.length + item.hiddenProposers }))
    .sort((a, b) => b.weight - a.weight || a.movie.title.localeCompare(b.movie.title));
  const excluded = items
    .filter((item) => item.availability !== "ELIGIBLE")
    .sort((a, b) => a.movie.title.localeCompare(b.movie.title));
  return { candidates, excluded };
}
