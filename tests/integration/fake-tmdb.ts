import {
  type DiscoverFilters,
  type Genre,
  type MovieDetails,
  type MovieSummary,
  type Offer,
  type ProviderInfo,
  type TmdbClient,
  TmdbError,
} from "@/lib/tmdb/types";

export const NETFLIX = 8;
export const PRIME = 119;
export const SKY = 29;
export const AMAZON_STORE = 10;

export const catalog: ProviderInfo[] = [
  { id: NETFLIX, name: "Netflix", logoPath: "/netflix.jpg" },
  { id: PRIME, name: "Amazon Prime Video", logoPath: "/prime.jpg" },
  { id: SKY, name: "Sky Go", logoPath: "/sky.jpg" },
  { id: AMAZON_STORE, name: "Amazon Video", logoPath: "/amazon.jpg" },
];

export const genres: Genre[] = [
  { id: 878, name: "Fantascienza" },
  { id: 35, name: "Commedia" },
];

export function summary(tmdbId: number, title: string, genreIds: number[] = [878]): MovieSummary {
  return {
    tmdbId,
    title,
    originalTitle: title,
    overview: `${title} overview`,
    releaseDate: "2014-11-04",
    posterPath: `/${tmdbId}.jpg`,
    backdropPath: null,
    genreIds,
    originalLanguage: "en",
    voteAverage: 7.5,
    voteCount: 1000,
  };
}

export const flatrate = (providerId: number): Offer => ({
  providerId,
  monetizationType: "flatrate",
});
export const rent = (providerId: number): Offer => ({ providerId, monetizationType: "rent" });

type FakeMovie = { summary: MovieSummary; offers: Offer[]; runtimeMinutes?: number };

/** In-memory stand-in for the TMDB API, used only by tests. Counts the calls it receives. */
export function createFakeTmdb(initial: FakeMovie[] = []) {
  const movies = new Map<number, FakeMovie>(initial.map((m) => [m.summary.tmdbId, m]));
  const calls = {
    search: [] as { query: string; page?: number; year?: number }[],
    details: [] as number[],
    watchProviders: [] as number[],
    discover: [] as DiscoverFilters[],
    providerCatalog: 0,
  };
  const failing = { watchProviders: false, details: false, search: false, discover: false };
  const failingMovies = new Set<number>();
  let discoverReturnsEverything = false;
  let discoverPages: MovieSummary[][] | null = null;

  const down = () => new TmdbError("unavailable", "fake TMDB is down", 503);
  const pageOf = (list: MovieSummary[]) => ({
    page: 1,
    totalPages: 1,
    totalResults: list.length,
    results: list,
  });

  const client: TmdbClient = {
    async searchMovies(input) {
      calls.search.push(input);
      if (failing.search) throw down();
      const found = [...movies.values()]
        .map((m) => m.summary)
        .filter((s) => s.title.toLowerCase().includes(input.query.toLowerCase()))
        .filter((s) => input.year === undefined || s.releaseDate?.startsWith(String(input.year)));
      return pageOf(found);
    },
    async getMovieDetails(tmdbId) {
      calls.details.push(tmdbId);
      if (failing.details) throw down();
      const movie = movies.get(tmdbId);
      if (!movie) throw new TmdbError("not_found", "no such movie", 404);
      const {
        genreIds,
        voteAverage: _average,
        voteCount: _count,
        originalLanguage: _lang,
        ...rest
      } = movie.summary;
      return {
        ...rest,
        runtimeMinutes: movie.runtimeMinutes ?? 120,
        genres: genres.filter((g) => genreIds.includes(g.id)),
        extras: {
          tagline: null,
          voteAverage: null,
          voteCount: 0,
          originalLanguage: null,
          countries: [],
          directors: [],
          writers: [],
          cast: [],
          trailerKey: null,
          fallbackOverview: null,
        },
      } satisfies MovieDetails;
    },
    async getMovieWatchProviders(tmdbId) {
      calls.watchProviders.push(tmdbId);
      if (failing.watchProviders || failingMovies.has(tmdbId)) throw down();
      return movies.get(tmdbId)?.offers ?? [];
    },
    async getAvailableProviders() {
      calls.providerCatalog++;
      return catalog;
    },
    async getGenres() {
      return genres;
    },
    async discoverMovies(filters) {
      calls.discover.push(filters);
      if (failing.discover) throw down();
      if (discoverPages) {
        return {
          page: filters.page ?? 1,
          totalPages: discoverPages.length,
          totalResults: discoverPages.flat().length,
          results: discoverPages[(filters.page ?? 1) - 1] ?? [],
        };
      }
      const list = [...movies.values()]
        .filter(
          (m) =>
            discoverReturnsEverything ||
            m.offers.some(
              (o) =>
                filters.providerIds.includes(o.providerId) &&
                filters.monetizationTypes.includes(o.monetizationType),
            ),
        )
        .map((m) => m.summary);
      return pageOf(list);
    },
  };

  return {
    client,
    calls,
    setOffers(tmdbId: number, offers: Offer[]) {
      const movie = movies.get(tmdbId);
      if (movie) movie.offers = offers;
    },
    add(movie: FakeMovie) {
      movies.set(movie.summary.tmdbId, movie);
    },
    failWatchProviders(value = true) {
      failing.watchProviders = value;
    },
    failWatchProvidersFor(tmdbId: number) {
      failingMovies.add(tmdbId);
    },
    failDetails(value = true) {
      failing.details = value;
    },
    failSearch(value = true) {
      failing.search = value;
    },
    /** Makes discover return these pages, one list per TMDB page, whatever the filters. */
    setDiscoverPages(pages: MovieSummary[][]) {
      discoverPages = pages;
    },
    /** Simulates TMDB's discover filter being out of date with its own availability data. */
    discoverReturnsEverything(value = true) {
      discoverReturnsEverything = value;
    },
  };
}
