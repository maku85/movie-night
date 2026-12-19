import type { ZodType } from "zod";
import { toMovieDetails, toMovieSummary, toOffers } from "./normalize";
import {
  genresSchema,
  movieDetailsSchema,
  providerCatalogSchema,
  searchPageSchema,
  watchProvidersSchema,
} from "./schemas";
import { type DiscoverFilters, type MovieSearchPage, type TmdbClient, TmdbError } from "./types";

export type TmdbClientOptions = {
  token: string;
  baseUrl?: string;
  language?: string;
  timeoutMs?: number;
  maxRetries?: number;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
};

const DEFAULT_BASE_URL = "https://api.themoviedb.org/3";
const MAX_PAGE = 500;
const BASE_BACKOFF_MS = 500;
const MAX_RETRY_DELAY_MS = 5000;

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function retryDelay(response: Response | null, attempt: number): number {
  const retryAfter = Number(response?.headers.get("retry-after"));
  const requested = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : null;
  return Math.min(requested ?? BASE_BACKOFF_MS * 2 ** attempt, MAX_RETRY_DELAY_MS);
}

function failureFor(status: number): TmdbError {
  if (status === 401 || status === 403) {
    return new TmdbError("unauthorized", "TMDB rejected the credentials", status);
  }
  if (status === 404) {
    return new TmdbError("not_found", "TMDB resource not found", status);
  }
  if (status === 429) {
    return new TmdbError("rate_limited", "TMDB rate limit reached", status);
  }
  if (status >= 500) {
    return new TmdbError("unavailable", "TMDB is unavailable", status);
  }
  return new TmdbError("bad_request", "TMDB rejected the request", status);
}

const clampPage = (page: number | undefined) =>
  Math.min(Math.max(Math.trunc(page ?? 1), 1), MAX_PAGE);

/**
 * Server-side TMDB client: bearer auth, timeout, retries with backoff on 429 and 5xx, and every
 * response validated before it is used. The token never appears in errors.
 */
const SORT_BY = {
  popular: "popularity.desc",
  rating: "vote_average.desc",
  newest: "primary_release_date.desc",
} as const;

/**
 * Sorting by rating or date, and any rating floor, need a minimum number of votes: without it a
 * film with three votes tops the list. "Newest" must not start with films not out yet.
 */
function discoverSortAndLimits({
  sort = "popular",
  minRating,
  maxRuntimeMinutes,
  language,
}: DiscoverFilters) {
  const minVotes = Math.max(
    sort === "rating" ? 300 : 0,
    sort === "newest" ? 10 : 0,
    minRating ? 100 : 0,
  );
  return {
    sort_by: SORT_BY[sort],
    "vote_average.gte": minRating,
    "vote_count.gte": minVotes || undefined,
    "primary_release_date.lte":
      sort === "newest" ? new Date().toISOString().slice(0, 10) : undefined,
    // 0 is how TMDB stores an unknown runtime, and shorts are not an evening's film.
    "with_runtime.lte": maxRuntimeMinutes,
    "with_runtime.gte": maxRuntimeMinutes ? 40 : undefined,
    with_original_language: language,
  };
}

export function createTmdbClient(options: TmdbClientOptions): TmdbClient {
  const baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/$/, "");
  const language = options.language ?? "it-IT";
  // ISO 639-1 part of `it-IT`: trailers and translations are tagged with it.
  const videoLanguage = language.slice(0, 2);
  const timeoutMs = options.timeoutMs ?? 8000;
  const maxRetries = options.maxRetries ?? 2;
  const fetchImpl = options.fetch ?? fetch;
  const sleep = options.sleep ?? defaultSleep;

  async function request<T>(
    path: string,
    params: Record<string, string | number | boolean | undefined>,
    schema: ZodType<T>,
  ): Promise<T> {
    const url = new URL(`${baseUrl}${path}`);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    }

    for (let attempt = 0; ; attempt++) {
      let response: Response | null = null;
      try {
        response = await fetchImpl(url, {
          headers: { Authorization: `Bearer ${options.token}`, Accept: "application/json" },
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch {
        // Network failure or timeout.
      }

      if (response?.ok) {
        let body: unknown;
        try {
          body = await response.json();
        } catch {
          throw new TmdbError("invalid_response", "TMDB sent a response that is not JSON");
        }
        const parsed = schema.safeParse(body);
        if (!parsed.success) {
          throw new TmdbError("invalid_response", "TMDB response has an unexpected shape");
        }
        return parsed.data;
      }

      const retryable = response === null || response.status === 429 || response.status >= 500;
      if (!retryable) {
        throw failureFor(response?.status ?? 0);
      }
      if (attempt >= maxRetries) {
        throw response ? failureFor(response.status) : failureFor(503);
      }
      await sleep(retryDelay(response, attempt));
    }
  }

  const toPage = (raw: ReturnType<typeof searchPageSchema.parse>): MovieSearchPage => ({
    page: raw.page,
    totalPages: raw.total_pages,
    totalResults: raw.total_results,
    results: raw.results.map(toMovieSummary),
  });

  return {
    async searchMovies({ query, page, year }) {
      const raw = await request(
        "/search/movie",
        {
          query,
          language,
          page: clampPage(page),
          include_adult: false,
          primary_release_year: year,
        },
        searchPageSchema,
      );
      return toPage(raw);
    },

    async getMovieDetails(tmdbId) {
      return toMovieDetails(
        await request(
          `/movie/${tmdbId}`,
          {
            language,
            append_to_response: "videos,credits,translations",
            include_video_language: `${videoLanguage},en`,
          },
          movieDetailsSchema,
        ),
        videoLanguage,
      );
    },

    async getMovieWatchProviders(tmdbId, region) {
      const raw = await request(`/movie/${tmdbId}/watch/providers`, {}, watchProvidersSchema);
      return toOffers(raw, region);
    },

    async getAvailableProviders(region) {
      const raw = await request(
        "/watch/providers/movie",
        { watch_region: region.toUpperCase(), language },
        providerCatalogSchema,
      );
      const priority = (p: (typeof raw.results)[number]) =>
        p.display_priorities?.[region.toUpperCase()] ?? Number.MAX_SAFE_INTEGER;
      return [...raw.results]
        .sort((a, b) => priority(a) - priority(b) || a.provider_name.localeCompare(b.provider_name))
        .map((p) => ({ id: p.provider_id, name: p.provider_name, logoPath: p.logo_path ?? null }));
    },

    async getGenres() {
      return (await request("/genre/movie/list", { language }, genresSchema)).genres;
    },

    async discoverMovies(filters) {
      const raw = await request(
        "/discover/movie",
        {
          language,
          watch_region: filters.region.toUpperCase(),
          with_watch_providers: filters.providerIds.join("|"),
          with_watch_monetization_types: filters.monetizationTypes.join("|"),
          with_genres: filters.genreId,
          primary_release_year: filters.year,
          ...discoverSortAndLimits(filters),
          include_adult: false,
          page: clampPage(filters.page),
        },
        searchPageSchema,
      );
      return toPage(raw);
    },
  };
}
