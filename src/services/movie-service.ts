import { eq, sql } from "drizzle-orm";
import { movies } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";
import { type MovieDetails, type MovieSummary, type TmdbClient, TmdbError } from "@/lib/tmdb/types";

export type MovieRow = typeof movies.$inferSelect;

export const METADATA_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Stores what search and discover results carry. Details that only the details endpoint knows
 * (runtime, genres) are left alone, so a search never wipes them.
 */
export async function upsertMovieSummaries(
  db: Database,
  summaries: readonly MovieSummary[],
  now: Date,
): Promise<MovieRow[]> {
  // Always write in the same order: concurrent searches returning the same movies in different
  // orders would otherwise lock rows in opposite orders and deadlock.
  const unique = [...new Map(summaries.map((s) => [s.tmdbId, s])).values()].sort(
    (a, b) => a.tmdbId - b.tmdbId,
  );
  if (unique.length === 0) {
    return [];
  }
  return db
    .insert(movies)
    .values(
      unique.map((s) => ({
        tmdbId: s.tmdbId,
        title: s.title,
        originalTitle: s.originalTitle,
        overview: s.overview,
        releaseDate: s.releaseDate,
        posterPath: s.posterPath,
        backdropPath: s.backdropPath,
        metadataUpdatedAt: now,
      })),
    )
    .onConflictDoUpdate({
      target: movies.tmdbId,
      set: {
        title: sql`excluded.title`,
        originalTitle: sql`excluded.original_title`,
        overview: sql`excluded.overview`,
        releaseDate: sql`excluded.release_date`,
        posterPath: sql`excluded.poster_path`,
        backdropPath: sql`excluded.backdrop_path`,
      },
    })
    .returning();
}

export async function upsertMovieDetails(
  db: Database,
  details: MovieDetails,
  now: Date,
): Promise<MovieRow> {
  const values = {
    title: details.title,
    originalTitle: details.originalTitle,
    overview: details.overview,
    releaseDate: details.releaseDate,
    runtimeMinutes: details.runtimeMinutes,
    posterPath: details.posterPath,
    backdropPath: details.backdropPath,
    genres: details.genres,
    extras: details.extras,
    metadataUpdatedAt: now,
  };
  const [row] = await db
    .insert(movies)
    .values({ tmdbId: details.tmdbId, ...values })
    .onConflictDoUpdate({ target: movies.tmdbId, set: values })
    .returning();
  return row;
}

/** A row created from a search has no runtime or extras yet, so it counts as needing details. */
function needsRefresh(row: MovieRow, now: Date): boolean {
  return (
    row.runtimeMinutes === null ||
    row.extras === null ||
    // Stored before the English plot was kept.
    !("fallbackOverview" in row.extras) ||
    now.getTime() - row.metadataUpdatedAt.getTime() > METADATA_TTL_MS
  );
}

/**
 * Returns the stored movie, refreshing it from TMDB when it is missing or stale. If TMDB is down
 * and an older copy exists, the copy is used: stale metadata is better than no page.
 */
export async function ensureMovieDetails(
  db: Database,
  client: TmdbClient,
  tmdbId: number,
  { now = new Date(), force = false }: { now?: Date; force?: boolean } = {},
): Promise<MovieRow> {
  const [existing] = await db.select().from(movies).where(eq(movies.tmdbId, tmdbId)).limit(1);
  if (existing && !force && !needsRefresh(existing, now)) {
    return existing;
  }
  try {
    return await upsertMovieDetails(db, await client.getMovieDetails(tmdbId), now);
  } catch (error) {
    if (existing && error instanceof TmdbError && error.kind !== "not_found") {
      return existing;
    }
    throw error;
  }
}
