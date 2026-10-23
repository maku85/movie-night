import { and, eq, inArray } from "drizzle-orm";
import { screenings } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";
import { type Availability, evaluateEligibility } from "@/lib/tmdb/eligibility";
import type { MovieSummary, Offer, TmdbClient } from "@/lib/tmdb/types";
import { getOffersForMovies } from "./availability-service";
import { type GroupContext, loadGroupContext } from "./group-context-service";
import { ensureMovieDetails, type MovieRow, upsertMovieSummaries } from "./movie-service";

export type CatalogItem = MovieSummary & {
  movieId: string;
  availability: Availability;
  /** The offers that make the movie eligible for this group. */
  offers: Offer[];
};

export type CatalogPage = {
  mode: "search" | "discover";
  items: CatalogItem[];
  page: number;
  totalPages: number;
  totalResults: number;
  /** False when browsing has nothing to show only because no streaming service is set up. */
  providersConfigured: boolean;
  region: string;
  groupProviders: { id: number; name: string }[];
};

type Options = { now?: Date };

/** Which movies the group already watched or currently has selected. */
async function loadMovieStates(db: Database, groupId: string, movieIds: readonly string[]) {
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

async function evaluate(
  db: Database,
  client: TmdbClient,
  context: GroupContext,
  rows: readonly MovieRow[],
  now: Date,
) {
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

/**
 * Text search when there is a query, otherwise a browse of what the group's streaming services
 * offer. Either way every movie is checked for eligibility here: TMDB's discover filter is only
 * a shortcut and is not trusted as the source of truth.
 */
export async function browseCatalog(
  db: Database,
  client: TmdbClient,
  input: { groupId: string; query?: string; page: number; genreId?: number; year?: number },
  { now = new Date() }: Options = {},
): Promise<CatalogPage> {
  const context = await loadGroupContext(db, input.groupId);
  const providersConfigured = context.providers.length > 0;
  const mode = input.query ? "search" : "discover";

  if (mode === "discover" && !providersConfigured) {
    return {
      mode,
      items: [],
      page: 1,
      totalPages: 0,
      totalResults: 0,
      providersConfigured,
      region: context.region,
      groupProviders: context.providers,
    };
  }

  const found =
    mode === "search"
      ? await client.searchMovies({ query: input.query ?? "", page: input.page, year: input.year })
      : await client.discoverMovies({
          region: context.region,
          providerIds: context.providers.map((p) => p.id),
          monetizationTypes: context.allowedTypes,
          genreId: input.genreId,
          year: input.year,
          page: input.page,
        });

  // Text search has no genre filter on TMDB's side: filter this page's results.
  const results =
    mode === "search" && input.genreId !== undefined
      ? found.results.filter((movie) => movie.genreIds.includes(input.genreId as number))
      : found.results;

  const rows = await upsertMovieSummaries(db, results, now);
  const byTmdbId = new Map(rows.map((row) => [row.tmdbId, row]));
  const evaluations = await evaluate(db, client, context, rows, now);

  const items = results.flatMap((movie): CatalogItem[] => {
    const row = byTmdbId.get(movie.tmdbId);
    const evaluation = row && evaluations.get(row.id);
    return row && evaluation
      ? [
          {
            ...movie,
            movieId: row.id,
            availability: evaluation.availability,
            offers: evaluation.matchingOffers,
          },
        ]
      : [];
  });

  return {
    mode,
    items,
    page: found.page,
    totalPages: found.totalPages,
    totalResults: found.totalResults,
    providersConfigured,
    region: context.region,
    groupProviders: context.providers,
  };
}

export type MovieDetail = {
  movie: MovieRow;
  availability: Availability;
  /** Offers that count for this group. */
  offers: Offer[];
  /** Every offer TMDB lists in the group's country; null if it could not be checked. */
  allOffers: Offer[] | null;
  region: string;
  groupProviders: { id: number; name: string }[];
};

export async function getMovieDetail(
  db: Database,
  client: TmdbClient,
  input: { groupId: string; tmdbId: number },
  { now = new Date() }: Options = {},
): Promise<MovieDetail> {
  const context = await loadGroupContext(db, input.groupId);
  const movie = await ensureMovieDetails(db, client, input.tmdbId, { now });
  const [offersByMovie, states] = await Promise.all([
    getOffersForMovies(db, client, [movie], { region: context.region, now }),
    loadMovieStates(db, context.groupId, [movie.id]),
  ]);
  const allOffers = offersByMovie.get(movie.id) ?? null;
  const evaluation = evaluateEligibility({
    offers: allOffers,
    providerIds: context.providerIds,
    allowedTypes: context.allowedTypes,
    watched: states.watched.has(movie.id),
    active: states.active.has(movie.id),
  });
  return {
    movie,
    availability: evaluation.availability,
    offers: evaluation.matchingOffers,
    allOffers,
    region: context.region,
    groupProviders: context.providers,
  };
}
