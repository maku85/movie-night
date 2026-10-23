import { and, eq, inArray } from "drizzle-orm";
import { screenings } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { type Availability, evaluateEligibility } from "@/lib/tmdb/eligibility";
import type { Offer, TmdbClient } from "@/lib/tmdb/types";
import { getOffersForMovies, readFreshOffers } from "./availability-service";
import type { GroupContext } from "./group-context-service";
import type { MovieRow } from "./movie-service";

export type Evaluation = { availability: Availability; matchingOffers: Offer[] };

/** Which movies the group already watched or currently has selected. */
export async function loadMovieStates(db: Database, groupId: string, movieIds: readonly string[]) {
  const watched = new Set<string>();
  const active = new Set<string>();
  if (movieIds.length === 0) {
    return { watched, active };
  }
  const rows = await db
    .select({ movieId: screenings.movieId, status: screenings.status })
    .from(screenings)
    .where(
      and(
        eq(screenings.groupId, groupId),
        inArray(screenings.movieId, [...movieIds]),
        inArray(screenings.status, ["SELECTED", "POSTPONED", "WATCHED"]),
      ),
    );
  for (const row of rows) {
    (row.status === "WATCHED" ? watched : active).add(row.movieId);
  }
  return { watched, active };
}

/** Eligibility of each movie for the group, refreshing stale availability from TMDB. */
export async function evaluateMovies(
  db: Database,
  client: TmdbClient,
  context: GroupContext,
  rows: readonly MovieRow[],
  now: Date,
): Promise<Map<string, Evaluation>> {
  const [offersByMovie, states] = await Promise.all([
    getOffersForMovies(db, client, rows, { region: context.region, now }),
    loadMovieStates(
      db,
      context.groupId,
      rows.map((row) => row.id),
    ),
  ]);
  return new Map(
    rows.map((row) => [
      row.id,
      evaluateEligibility({
        offers: offersByMovie.get(row.id) ?? null,
        providerIds: context.providerIds,
        allowedTypes: context.allowedTypes,
        watched: states.watched.has(row.id),
        active: states.active.has(row.id),
      }),
    ]),
  );
}

/** Same verdict as `evaluateMovies`, but only from the cache: for use inside a transaction. */
export async function evaluateFromCache(
  db: Database,
  context: GroupContext,
  rows: readonly MovieRow[],
  now: Date,
): Promise<Map<string, Evaluation>> {
  // One query after the other: `db` may be a transaction, which has a single connection.
  const ids = rows.map((row) => row.id);
  const offersByMovie = await readFreshOffers(db, ids, context.region, now);
  const states = await loadMovieStates(db, context.groupId, ids);
  return new Map(
    rows.map((row) => [
      row.id,
      evaluateEligibility({
        offers: offersByMovie.get(row.id) ?? null,
        providerIds: context.providerIds,
        allowedTypes: context.allowedTypes,
        watched: states.watched.has(row.id),
        active: states.active.has(row.id),
      }),
    ]),
  );
}

/** Throws the error that explains why a movie cannot be proposed or picked; nothing if it can. */
export function assertEligible(availability: Availability | undefined): void {
  switch (availability) {
    case "ELIGIBLE":
      return;
    case "WATCHED":
      throw new DomainError("MOVIE_ALREADY_WATCHED", "The group already watched this movie");
    case "ACTIVE":
      throw new DomainError("MOVIE_ALREADY_SELECTED", "This movie is the current selection");
    case "NOT_AVAILABLE":
      throw new DomainError("MOVIE_NOT_AVAILABLE", "Not available on the group's services");
    default:
      throw new DomainError("CATALOG_UNAVAILABLE", "Availability could not be verified");
  }
}
