import { and, eq, gt, inArray } from "drizzle-orm";
import { mapLimit } from "@/lib/concurrency";
import { movieAvailabilityCache, movieAvailabilityChecks } from "@/lib/db/schema";
import { withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import {
  MONETIZATION_TYPES,
  type MonetizationType,
  type Offer,
  type TmdbClient,
  TmdbError,
} from "@/lib/tmdb/types";

export const AVAILABILITY_TTL_MS = 12 * 60 * 60 * 1000;
const DEFAULT_CONCURRENCY = 6;

type MovieRef = { id: string; tmdbId: number };
type Options = { region: string; now?: Date; concurrency?: number };

function isMonetizationType(value: string): value is MonetizationType {
  return (MONETIZATION_TYPES as readonly string[]).includes(value);
}

/**
 * Replaces everything we know about a movie in a region. The check row is written first: its
 * row lock makes concurrent refreshes of the same movie take turns instead of colliding.
 */
async function storeAvailability(
  db: Database,
  movieId: string,
  region: string,
  offers: readonly Offer[],
  now: Date,
): Promise<void> {
  const expiresAt = new Date(now.getTime() + AVAILABILITY_TTL_MS);
  await withTransaction(db, async (tx) => {
    await tx
      .insert(movieAvailabilityChecks)
      .values({ movieId, region, hasOffers: offers.length > 0, checkedAt: now, expiresAt })
      .onConflictDoUpdate({
        target: [movieAvailabilityChecks.movieId, movieAvailabilityChecks.region],
        set: { hasOffers: offers.length > 0, checkedAt: now, expiresAt },
      });
    await tx
      .delete(movieAvailabilityCache)
      .where(
        and(eq(movieAvailabilityCache.movieId, movieId), eq(movieAvailabilityCache.region, region)),
      );
    if (offers.length > 0) {
      await tx.insert(movieAvailabilityCache).values(
        offers.map((offer) => ({
          movieId,
          region,
          providerId: offer.providerId,
          monetizationType: offer.monetizationType,
          checkedAt: now,
          expiresAt,
        })),
      );
    }
  });
}

/**
 * What the cache knows, with no call to TMDB. A movie with a fresh check has its offers (possibly
 * none); anything else is absent from the result and must be treated as unknown.
 */
export async function readFreshOffers(
  db: Database,
  movieIds: readonly string[],
  region: string,
  now: Date,
): Promise<Map<string, Offer[]>> {
  const result = new Map<string, Offer[]>();
  if (movieIds.length === 0) {
    return result;
  }
  const regionCode = region.toUpperCase();

  const fresh = await db
    .select({ movieId: movieAvailabilityChecks.movieId })
    .from(movieAvailabilityChecks)
    .where(
      and(
        inArray(movieAvailabilityChecks.movieId, [...movieIds]),
        eq(movieAvailabilityChecks.region, regionCode),
        gt(movieAvailabilityChecks.expiresAt, now),
      ),
    );
  const freshIds = fresh.map((row) => row.movieId);
  if (freshIds.length === 0) {
    return result;
  }

  const cached = await db
    .select()
    .from(movieAvailabilityCache)
    .where(
      and(
        inArray(movieAvailabilityCache.movieId, freshIds),
        eq(movieAvailabilityCache.region, regionCode),
      ),
    );
  for (const id of freshIds) {
    result.set(id, []);
  }
  for (const row of cached) {
    if (isMonetizationType(row.monetizationType)) {
      result.get(row.movieId)?.push({
        providerId: row.providerId,
        monetizationType: row.monetizationType,
      });
    }
  }
  return result;
}

/**
 * The streaming offers of each movie in a region, from the cache while it is fresh and from TMDB
 * otherwise. `null` means "could not be checked": a missing or expired cache entry never counts
 * as availability, and neither does a TMDB failure.
 */
export async function getOffersForMovies(
  db: Database,
  client: TmdbClient,
  movieRefs: readonly MovieRef[],
  { region, now = new Date(), concurrency = DEFAULT_CONCURRENCY }: Options,
): Promise<Map<string, Offer[] | null>> {
  const regionCode = region.toUpperCase();
  const fresh = await readFreshOffers(
    db,
    movieRefs.map((m) => m.id),
    regionCode,
    now,
  );
  const result = new Map<string, Offer[] | null>(fresh);

  const stale = movieRefs.filter((m) => !fresh.has(m.id));
  await mapLimit(stale, concurrency, async (movie) => {
    try {
      const offers = await client.getMovieWatchProviders(movie.tmdbId, regionCode);
      await storeAvailability(db, movie.id, regionCode, offers, now);
      result.set(movie.id, offers);
    } catch (error) {
      if (!(error instanceof TmdbError)) {
        throw error;
      }
      result.set(movie.id, null);
    }
  });

  return result;
}
