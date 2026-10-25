import type { CatalogQuery } from "@/lib/validation/catalog";
import type { MovieRow } from "@/services/movie-service";

export type ListFilters = Pick<
  CatalogQuery,
  "genre" | "year" | "minRating" | "maxRuntime" | "language"
> & {
  /** Re-orders the list; left out, the list keeps its own order. */
  sort?: "rating" | "newest";
};

/** The TMDB average only counts with this many votes, as everywhere else in the app. */
const MIN_VOTES = 20;

const ratingOf = (movie: MovieRow): number | null =>
  movie.extras && movie.extras.voteCount >= MIN_VOTES ? movie.extras.voteAverage : null;

/** The filters of a query that apply to a list: the sort is only kept when the list can use it. */
export function listFiltersOf(query: CatalogQuery): ListFilters {
  return {
    genre: query.genre,
    year: query.year,
    minRating: query.minRating,
    maxRuntime: query.maxRuntime,
    language: query.language,
    sort: query.sort === "rating" || query.sort === "newest" ? query.sort : undefined,
  };
}

export function hasListFilters(filters: ListFilters): boolean {
  return Object.values(filters).some((value) => value !== undefined);
}

/**
 * Whether a movie passes the filters. Like the theme, a movie with no data for a filter in use
 * (no runtime, no language, too few votes) does not pass: when in doubt it is left out.
 */
export function matchesListFilters(movie: MovieRow, filters: ListFilters): boolean {
  if (filters.genre !== undefined && !movie.genres.some((genre) => genre.id === filters.genre)) {
    return false;
  }
  if (filters.year !== undefined && Number(movie.releaseDate?.slice(0, 4)) !== filters.year) {
    return false;
  }
  if (filters.minRating !== undefined) {
    const rating = ratingOf(movie);
    if (rating === null || rating < filters.minRating) {
      return false;
    }
  }
  if (filters.maxRuntime !== undefined) {
    if (movie.runtimeMinutes === null || movie.runtimeMinutes > filters.maxRuntime) {
      return false;
    }
  }
  if (filters.language !== undefined && movie.extras?.originalLanguage !== filters.language) {
    return false;
  }
  return true;
}

/** Keeps the items that pass the filters, then sorts them if asked; the sort is stable. */
export function filterList<T extends { movie: MovieRow }>(
  items: readonly T[],
  filters: ListFilters,
): T[] {
  const kept = items.filter((item) => matchesListFilters(item.movie, filters));
  if (filters.sort === "rating") {
    return kept.sort((a, b) => (ratingOf(b.movie) ?? -1) - (ratingOf(a.movie) ?? -1));
  }
  if (filters.sort === "newest") {
    return kept.sort((a, b) =>
      (b.movie.releaseDate ?? "").localeCompare(a.movie.releaseDate ?? ""),
    );
  }
  return kept;
}
