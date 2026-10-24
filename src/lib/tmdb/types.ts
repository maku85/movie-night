export type MonetizationType = "flatrate" | "rent" | "buy" | "ads" | "free";

export const MONETIZATION_TYPES: readonly MonetizationType[] = [
  "flatrate",
  "rent",
  "buy",
  "ads",
  "free",
];

/** What a catalog entry carries in search and discover results. */
export type MovieSummary = {
  tmdbId: number;
  title: string;
  originalTitle: string;
  overview: string;
  /** `YYYY-MM-DD`, or null when TMDB has no valid date. */
  releaseDate: string | null;
  posterPath: string | null;
  backdropPath: string | null;
  genreIds: number[];
  /** ISO 639-1 code, e.g. "en". */
  originalLanguage: string | null;
  /** 0-10 average of TMDB users; null while nobody has voted. */
  voteAverage: number | null;
  voteCount: number;
};

export type Genre = { id: number; name: string };

/** What the movie page shows beyond the summary. Stored with the movie, so it costs no extra call. */
export type MovieExtras = {
  tagline: string | null;
  /** 0-10 average of TMDB users; null while nobody has voted. */
  voteAverage: number | null;
  voteCount: number;
  /** ISO 639-1 code, e.g. "en". */
  originalLanguage: string | null;
  /** ISO 3166-1 codes of the production countries. */
  countries: string[];
  directors: string[];
  writers: string[];
  /** The first billed actors, in billing order. */
  cast: { name: string; character: string | null }[];
  /** YouTube key of the best trailer, null when TMDB lists none. */
  trailerKey: string | null;
  /** The English plot, kept only when TMDB has no Italian one. */
  fallbackOverview: string | null;
};

export type MovieDetails = Omit<
  MovieSummary,
  "genreIds" | "voteAverage" | "voteCount" | "originalLanguage"
> & {
  runtimeMinutes: number | null;
  genres: Genre[];
  extras: MovieExtras;
};

export type MovieSearchPage = {
  page: number;
  totalPages: number;
  totalResults: number;
  results: MovieSummary[];
};

/** One way to watch a movie. Provider names and logos come from the provider catalog. */
export type Offer = { providerId: number; monetizationType: MonetizationType };

export type ProviderInfo = { id: number; name: string; logoPath: string | null };

export type DiscoverFilters = {
  region: string;
  providerIds: number[];
  monetizationTypes: MonetizationType[];
  genreId?: number;
  year?: number;
  page?: number;
  sort?: "popular" | "rating" | "newest";
  /** Minimum TMDB average, 0-10. */
  minRating?: number;
  maxRuntimeMinutes?: number;
  /** ISO 639-1 code of the original language. */
  language?: string;
};

export type TmdbClient = {
  searchMovies(input: { query: string; page?: number; year?: number }): Promise<MovieSearchPage>;
  getMovieDetails(tmdbId: number): Promise<MovieDetails>;
  getMovieWatchProviders(tmdbId: number, region: string): Promise<Offer[]>;
  getAvailableProviders(region: string): Promise<ProviderInfo[]>;
  getGenres(): Promise<Genre[]>;
  discoverMovies(filters: DiscoverFilters): Promise<MovieSearchPage>;
};

export type TmdbErrorKind =
  | "not_found"
  | "unauthorized"
  | "bad_request"
  | "rate_limited"
  | "unavailable"
  | "invalid_response";

const TMDB_ERROR = Symbol.for("movie-night.TmdbError");

export class TmdbError extends Error {
  readonly kind: TmdbErrorKind;
  readonly status?: number;
  readonly [TMDB_ERROR] = true;

  constructor(kind: TmdbErrorKind, message: string, status?: number) {
    super(message);
    this.name = "TmdbError";
    this.kind = kind;
    this.status = status;
  }

  // Next bundles pages and route handlers apart, each with its own copy of this class, and the
  // client cached on globalThis throws whichever copy created it. A plain instanceof would let a
  // TMDB outage escape as an internal error.
  static [Symbol.hasInstance](value: unknown): boolean {
    return typeof value === "object" && value !== null && TMDB_ERROR in value;
  }
}
