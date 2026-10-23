import { and, desc, eq, inArray } from "drizzle-orm";
import { memberships, movies, profiles, watchlistEntries } from "@/lib/db/schema";
import { lockGroup, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import type { Availability } from "@/lib/tmdb/eligibility";
import type { Offer, TmdbClient } from "@/lib/tmdb/types";
import { type Actor, assertMember } from "./authorization";
import { evaluateMovies, loadMovieStates } from "./eligibility-service";
import { loadGroupContext } from "./group-context-service";
import { ensureMovieDetails, type MovieRow } from "./movie-service";

type Options = { now?: Date };

export type Proposer = { profileId: string; displayName: string };

export type WatchlistItem = {
  movie: MovieRow;
  availability: Availability;
  /** The offers that make the movie eligible for this group. */
  offers: Offer[];
  /** Everyone in the group who proposed it: distinct members, current ones only. */
  proposers: Proposer[];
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
    })
    .from(watchlistEntries)
    .innerJoin(profiles, eq(profiles.id, watchlistEntries.profileId))
    .where(
      and(eq(watchlistEntries.groupId, groupId), inArray(watchlistEntries.movieId, [...movieIds])),
    )
    .orderBy(profiles.displayName, profiles.id);
  for (const row of rows) {
    const list = byMovie.get(row.movieId) ?? [];
    list.push({ profileId: row.profileId, displayName: row.displayName });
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

  switch (evaluation?.availability) {
    case "WATCHED":
      throw new DomainError("MOVIE_ALREADY_WATCHED", "The group already watched this movie");
    case "ACTIVE":
      throw new DomainError("MOVIE_ALREADY_SELECTED", "This movie is the current selection");
    case "NOT_AVAILABLE":
      throw new DomainError("MOVIE_NOT_AVAILABLE", "Not available on the group's services");
    case "UNKNOWN":
    case undefined:
      throw new DomainError("CATALOG_UNAVAILABLE", "Availability could not be verified");
    case "ELIGIBLE":
      break;
  }

  return withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertMember(tx, actor);

    const states = await loadMovieStates(tx, actor.groupId, [movie.id]);
    if (states.watched.has(movie.id)) {
      throw new DomainError("MOVIE_ALREADY_WATCHED", "The group already watched this movie");
    }
    if (states.active.has(movie.id)) {
      throw new DomainError("MOVIE_ALREADY_SELECTED", "This movie is the current selection");
    }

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

/** Turns proposals into list items, dropping movies the group already watched. */
async function buildItems(
  db: Database,
  client: TmdbClient,
  actor: Actor,
  rows: readonly MovieRow[],
  now: Date,
): Promise<WatchlistItem[]> {
  const context = await loadGroupContext(db, actor.groupId);
  const [evaluations, proposers] = await Promise.all([
    evaluateMovies(db, client, context, rows, now),
    loadProposers(
      db,
      actor.groupId,
      rows.map((row) => row.id),
    ),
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
        proposers: proposers.get(movie.id) ?? [],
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

/** Any member can read another member's proposals. */
export async function getMemberWatchlist(
  db: Database,
  client: TmdbClient,
  actor: Actor,
  memberProfileId: string,
  { now = new Date() }: Options = {},
): Promise<{ member: Proposer; items: WatchlistItem[] }> {
  await assertMember(db, actor);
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
  return { member, items: await buildItems(db, client, actor, rows, now) };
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
  await assertMember(db, actor);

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
  );

  const candidates = items
    .filter((item) => item.availability === "ELIGIBLE")
    .map((item) => ({ ...item, weight: item.proposers.length }))
    .sort((a, b) => b.weight - a.weight || a.movie.title.localeCompare(b.movie.title));
  const excluded = items
    .filter((item) => item.availability !== "ELIGIBLE")
    .sort((a, b) => a.movie.title.localeCompare(b.movie.title));
  return { candidates, excluded };
}
