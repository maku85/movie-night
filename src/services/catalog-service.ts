import { mapLimit } from "@/lib/concurrency";
import type { Database } from "@/lib/db/types";
import { visibleProposers } from "@/lib/proposers";
import { type Availability, evaluateEligibility } from "@/lib/tmdb/eligibility";
import {
  type DiscoverFilters,
  type MonetizationType,
  type MovieSearchPage,
  type MovieSummary,
  type Offer,
  type TmdbClient,
  TmdbError,
} from "@/lib/tmdb/types";
import { getOffersForMovies } from "./availability-service";
import { evaluateMovies, loadMovieStates } from "./eligibility-service";
import { isFeatureEnabled } from "./feature-service";
import { loadGroupContext } from "./group-context-service";
import { ensureMovieDetails, type MovieRow, upsertMovieSummaries } from "./movie-service";
import { loadProposers, type Proposer } from "./watchlist-service";

export type CatalogItem = MovieSummary & {
  movieId: string;
  availability: Availability;
  /** The offers that make the movie eligible for this group. */
  offers: Offer[];
  /** Members who already proposed it; only the viewer when proposals are anonymous. */
  proposers: Proposer[];
  /** Proposers not named because proposals are anonymous. */
  hiddenProposers: number;
  /** Null only when TMDB could not be reached for the details. */
  runtimeMinutes: number | null;
  /** The English plot, when TMDB has no Italian one. */
  fallbackOverview: string | null;
  /** The directors and the first billed actors, for the list view; empty until the details are known. */
  directors: string[];
  cast: string[];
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

const DETAILS_CONCURRENCY = 6;
const MAX_LISTED_DIRECTORS = 2;
const MAX_LISTED_CAST = 3;
// TMDB shows no page beyond the 500th.
const TMDB_MAX_PAGE = 500;
// Browsing drops what the group's own check rules out, often a third of a TMDB page or more, which
// would leave short pages and half-empty rows. Each page of ours is therefore two TMDB pages,
// always the same two, so page numbers stay stable and no movie is skipped or repeated.
const TMDB_PAGES_PER_PAGE = 2;

export async function discoverPage(
  client: TmdbClient,
  page: number,
  filtersFor: (tmdbPage: number) => DiscoverFilters,
): Promise<MovieSearchPage> {
  const first = (page - 1) * TMDB_PAGES_PER_PAGE + 1;
  const head = await client.discoverMovies(filtersFor(first));
  const tmdbPages = Math.min(head.totalPages, TMDB_MAX_PAGE);
  const rest: MovieSearchPage[] = [];
  for (let tmdbPage = first + 1; tmdbPage < first + TMDB_PAGES_PER_PAGE; tmdbPage++) {
    if (tmdbPage <= tmdbPages) {
      rest.push(await client.discoverMovies(filtersFor(tmdbPage)));
    }
  }
  const results = [
    ...new Map([head, ...rest].flatMap((p) => p.results).map((m) => [m.tmdbId, m])).values(),
  ];
  return {
    page,
    totalPages: Math.ceil(tmdbPages / TMDB_PAGES_PER_PAGE),
    totalResults: head.totalResults,
    results,
  };
}

type Options = { now?: Date };

/**
 * Text search when there is a query, otherwise a browse of what the group's streaming services
 * offer. Either way every movie is checked for eligibility here: TMDB's discover filter is only
 * a shortcut and is not trusted as the source of truth.
 */
export async function browseCatalog(
  db: Database,
  client: TmdbClient,
  input: {
    groupId: string;
    /** Whose proposals keep their name when proposals are anonymous; without it none do. */
    viewerProfileId?: string;
    query?: string;
    page: number;
    genreId?: number;
    year?: number;
    /** The deck's "surprise" order means nothing to a list of results and is ignored. */
    sort?: "popular" | "rating" | "newest" | "surprise";
    minRating?: number;
    maxRuntimeMinutes?: number;
    language?: string;
  },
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
      : await discoverPage(client, input.page, (tmdbPage) => ({
          region: context.region,
          providerIds: context.providers.map((p) => p.id),
          monetizationTypes: context.allowedTypes,
          genreId: input.genreId,
          year: input.year,
          page: tmdbPage,
          sort: input.sort === "surprise" ? undefined : input.sort,
          minRating: input.minRating,
          maxRuntimeMinutes: input.maxRuntimeMinutes,
          language: input.language,
        }));

  // Text search has no genre filter on TMDB's side: filter this page's results.
  const results =
    mode === "search" && input.genreId !== undefined
      ? found.results.filter((movie) => movie.genreIds.includes(input.genreId as number))
      : found.results;

  const summaries = await upsertMovieSummaries(db, results, now);
  // Search results carry no runtime: read the details of the movies that have none yet. They are
  // stored, so each movie costs one call, and a failure only leaves the runtime out of the card.
  const rows = await mapLimit(summaries, DETAILS_CONCURRENCY, async (row) => {
    if (row.runtimeMinutes !== null) {
      return row;
    }
    try {
      return await ensureMovieDetails(db, client, row.tmdbId, { now });
    } catch (error) {
      if (error instanceof TmdbError) {
        return row;
      }
      throw error;
    }
  });
  const byTmdbId = new Map(rows.map((row) => [row.tmdbId, row]));
  // A text search cannot be filtered by TMDB, so rating, runtime and language trim this page.
  // What a filter cannot be checked on (no runtime, no vote) is left out.
  const kept =
    mode === "search"
      ? results.filter((movie) => {
          const runtime = byTmdbId.get(movie.tmdbId)?.runtimeMinutes ?? null;
          return (
            (input.minRating === undefined ||
              (movie.voteAverage !== null && movie.voteAverage >= input.minRating)) &&
            (input.maxRuntimeMinutes === undefined ||
              (runtime !== null && runtime <= input.maxRuntimeMinutes)) &&
            (input.language === undefined || movie.originalLanguage === input.language)
          );
        })
      : results;
  const [evaluations, proposers, anonymous] = await Promise.all([
    evaluateMovies(db, client, context, rows, now),
    loadProposers(
      db,
      input.groupId,
      rows.map((row) => row.id),
    ),
    isFeatureEnabled(db, input.groupId, "ANONYMOUS_PROPOSALS"),
  ]);

  const items = kept.flatMap((movie): CatalogItem[] => {
    const row = byTmdbId.get(movie.tmdbId);
    const evaluation = row && evaluations.get(row.id);
    // TMDB's discover matches providers and monetization types independently (a movie rentable
    // on one service and in flatrate on another passes), so it returns more than the group can
    // stream. This list promises streaming: drop what the group's own check rules out.
    if (mode === "discover" && evaluation?.availability === "NOT_AVAILABLE") {
      return [];
    }
    return row && evaluation
      ? [
          {
            ...movie,
            movieId: row.id,
            availability: evaluation.availability,
            offers: evaluation.matchingOffers,
            ...visibleProposers(proposers.get(row.id) ?? [], {
              anonymous,
              viewerProfileId: input.viewerProfileId,
              availability: evaluation.availability,
            }),
            runtimeMinutes: row.runtimeMinutes,
            fallbackOverview: row.extras?.fallbackOverview ?? null,
            directors: row.extras?.directors.slice(0, MAX_LISTED_DIRECTORS) ?? [],
            cast: row.extras?.cast.slice(0, MAX_LISTED_CAST).map((member) => member.name) ?? [],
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
  /** Members who already proposed it; only the viewer when proposals are anonymous. */
  proposers: Proposer[];
  /** Proposers not named because proposals are anonymous. */
  hiddenProposers: number;
  region: string;
  groupProviders: { id: number; name: string }[];
  /** Ways of watching that count for this group. */
  allowedTypes: MonetizationType[];
};

export async function getMovieDetail(
  db: Database,
  client: TmdbClient,
  /** `viewerProfileId`: as in `browseCatalog`. */
  input: { groupId: string; tmdbId: number; viewerProfileId?: string },
  { now = new Date() }: Options = {},
): Promise<MovieDetail> {
  const context = await loadGroupContext(db, input.groupId);
  const movie = await ensureMovieDetails(db, client, input.tmdbId, { now });
  const [offersByMovie, states, anonymous] = await Promise.all([
    getOffersForMovies(db, client, [movie], { region: context.region, now }),
    loadMovieStates(db, context.groupId, [movie.id]),
    isFeatureEnabled(db, context.groupId, "ANONYMOUS_PROPOSALS"),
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
    ...visibleProposers(
      (await loadProposers(db, context.groupId, [movie.id])).get(movie.id) ?? [],
      { anonymous, viewerProfileId: input.viewerProfileId, availability: evaluation.availability },
    ),
    region: context.region,
    groupProviders: context.providers,
    allowedTypes: context.allowedTypes,
  };
}
