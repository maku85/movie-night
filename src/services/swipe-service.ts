import { and, desc, eq, inArray } from "drizzle-orm";
import { movies, watchlistDismissals, watchlistEntries } from "@/lib/db/schema";
import { lockGroup, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import type { TmdbClient } from "@/lib/tmdb/types";
import type { DeckFilters } from "@/lib/validation/catalog";
import { type Actor, assertMember } from "./authorization";
import { discoverPage } from "./catalog-service";
import { evaluateMovies } from "./eligibility-service";
import { assertFeatureEnabled } from "./feature-service";
import { loadGroupContext } from "./group-context-service";
import { type MovieRow, upsertMovieSummaries } from "./movie-service";
import { addToWatchlist, loadProposers } from "./watchlist-service";

type Options = { now?: Date };

export type SwipeCard = {
  movieId: string;
  tmdbId: number;
  title: string;
  releaseDate: string | null;
  overview: string;
  posterPath: string | null;
  voteAverage: number | null;
  /** Names of the group's services that make the movie eligible. */
  providers: string[];
  /** Other members who already proposed it. */
  proposedBy: string[];
  /** True when adding it too would raise its odds: only a weighted draw counts proposers. */
  raisesOdds: boolean;
};

export type SwipeDeck = {
  cards: SwipeCard[];
  /** The page to ask for next, or null when the catalog has nothing more for this group. */
  nextPage: number | null;
};

// A deck request gathers whole catalog pages until it has this many cards, so the cursor is a
// plain page number and no movie is skipped or shown twice. Most of a page can be dropped
// (dismissed, already proposed, not eligible), hence the cap on how far one request may look.
const TARGET_CARDS = 10;
const MAX_PAGES_PER_REQUEST = 4;

/**
 * The next cards of the member's deck: what the group's services offer, best rated first unless
 * the filters say otherwise. The filters are the catalog's, so the deck shows what the grid would.
 * TMDB's discover filter is only a shortcut: every movie goes through the eligibility check, and
 * what the member already proposed or dismissed is skipped here, on the server.
 */
export async function getSwipeDeck(
  db: Database,
  client: TmdbClient,
  actor: Actor,
  { page, filters = {} }: { page: number; filters?: DeckFilters },
  { now = new Date() }: Options = {},
): Promise<SwipeDeck> {
  await assertMember(db, actor);
  await assertFeatureEnabled(db, actor.groupId, "CATALOG_SWIPE");

  const context = await loadGroupContext(db, actor.groupId);
  if (context.providers.length === 0) {
    return { cards: [], nextPage: null };
  }

  const cards: SwipeCard[] = [];
  const seen = new Set<string>();
  let current = page;
  for (let looked = 0; looked < MAX_PAGES_PER_REQUEST; looked++) {
    const found = await discoverPage(client, current, (tmdbPage) => ({
      region: context.region,
      providerIds: context.providers.map((p) => p.id),
      monetizationTypes: context.allowedTypes,
      page: tmdbPage,
      genreId: filters.genre,
      year: filters.year,
      sort: filters.sort ?? "rating",
      minRating: filters.minRating,
      maxRuntimeMinutes: filters.maxRuntime,
      language: filters.language,
    }));
    const rows = await upsertMovieSummaries(db, found.results, now);
    const voteAverages = new Map(found.results.map((movie) => [movie.tmdbId, movie.voteAverage]));
    const skipped = await mySkippedMovieIds(
      db,
      actor,
      rows.map((row) => row.id),
    );
    const fresh = rows.filter((row) => !skipped.has(row.id));
    const evaluations = await evaluateMovies(db, client, context, fresh, now);
    const proposers = await loadProposers(
      db,
      actor.groupId,
      fresh.map((row) => row.id),
    );

    for (const row of fresh) {
      const evaluation = evaluations.get(row.id);
      if (evaluation?.availability !== "ELIGIBLE" || seen.has(row.id)) {
        continue;
      }
      seen.add(row.id);
      const providerIds = new Set(evaluation.matchingOffers.map((offer) => offer.providerId));
      // The member's own proposals are skipped above, so everyone listed here is someone else.
      const proposedBy = (proposers.get(row.id) ?? []).map((proposer) => proposer.displayName);
      cards.push({
        movieId: row.id,
        tmdbId: row.tmdbId,
        title: row.title,
        releaseDate: row.releaseDate,
        overview: row.overview,
        posterPath: row.posterPath,
        voteAverage: voteAverages.get(row.tmdbId) ?? null,
        providers: context.providers.filter((p) => providerIds.has(p.id)).map((p) => p.name),
        proposedBy,
        raisesOdds: proposedBy.length > 0 && context.selectionMethod === "WEIGHTED",
      });
    }

    current += 1;
    if (current > found.totalPages) {
      return { cards, nextPage: null };
    }
    if (cards.length >= TARGET_CARDS) {
      break;
    }
  }
  return { cards, nextPage: current };
}

/** Of these movies, the ones the member dismissed or already proposed. */
async function mySkippedMovieIds(
  db: Database,
  actor: Actor,
  movieIds: readonly string[],
): Promise<Set<string>> {
  if (movieIds.length === 0) {
    return new Set();
  }
  const ids = [...movieIds];
  const dismissed = await db
    .select({ movieId: watchlistDismissals.movieId })
    .from(watchlistDismissals)
    .where(
      and(
        eq(watchlistDismissals.groupId, actor.groupId),
        eq(watchlistDismissals.profileId, actor.profileId),
        inArray(watchlistDismissals.movieId, ids),
      ),
    );
  const proposed = await db
    .select({ movieId: watchlistEntries.movieId })
    .from(watchlistEntries)
    .where(
      and(
        eq(watchlistEntries.groupId, actor.groupId),
        eq(watchlistEntries.profileId, actor.profileId),
        inArray(watchlistEntries.movieId, ids),
      ),
    );
  return new Set([...dismissed, ...proposed].map((row) => row.movieId));
}

/** Swipe right: the same proposal as the "add to my list" button, so the same eligibility checks. */
export async function likeMovie(
  db: Database,
  client: TmdbClient,
  actor: Actor,
  tmdbId: number,
  options: Options = {},
): Promise<{ movieId: string; created: boolean }> {
  await assertMember(db, actor);
  await assertFeatureEnabled(db, actor.groupId, "CATALOG_SWIPE");
  return addToWatchlist(db, client, actor, tmdbId, options);
}

/** Swipe left: the movie stays out of the member's deck. Dismissing twice is harmless. */
export async function dismissMovie(
  db: Database,
  actor: Actor,
  movieId: string,
): Promise<{ dismissed: boolean }> {
  await assertMember(db, actor);
  return withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertMember(tx, actor);
    await assertFeatureEnabled(tx, actor.groupId, "CATALOG_SWIPE");

    const [movie] = await tx
      .select({ id: movies.id })
      .from(movies)
      .where(eq(movies.id, movieId))
      .limit(1);
    if (!movie) {
      throw new DomainError("NOT_FOUND", "Movie not found");
    }
    const [created] = await tx
      .insert(watchlistDismissals)
      .values({ groupId: actor.groupId, profileId: actor.profileId, movieId })
      .onConflictDoNothing()
      .returning({ id: watchlistDismissals.id });
    return { dismissed: Boolean(created) };
  });
}

/** Puts a dismissed movie back in the member's deck. Only the caller's own dismissals can be named. */
export async function restoreDismissed(
  db: Database,
  actor: Actor,
  movieId: string,
): Promise<{ restored: boolean }> {
  await assertMember(db, actor);
  await assertFeatureEnabled(db, actor.groupId, "CATALOG_SWIPE");
  const removed = await db
    .delete(watchlistDismissals)
    .where(
      and(
        eq(watchlistDismissals.groupId, actor.groupId),
        eq(watchlistDismissals.profileId, actor.profileId),
        eq(watchlistDismissals.movieId, movieId),
      ),
    )
    .returning({ id: watchlistDismissals.id });
  return { restored: removed.length > 0 };
}

/** The member's own dismissed movies, newest first. */
export async function listDismissed(db: Database, actor: Actor): Promise<MovieRow[]> {
  await assertMember(db, actor);
  await assertFeatureEnabled(db, actor.groupId, "CATALOG_SWIPE");
  const rows = await db
    .select({ movie: movies })
    .from(watchlistDismissals)
    .innerJoin(movies, eq(movies.id, watchlistDismissals.movieId))
    .where(
      and(
        eq(watchlistDismissals.groupId, actor.groupId),
        eq(watchlistDismissals.profileId, actor.profileId),
      ),
    )
    .orderBy(desc(watchlistDismissals.createdAt), movies.title);
  return rows.map((row) => row.movie);
}
