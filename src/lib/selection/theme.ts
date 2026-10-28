import type { Theme } from "@/lib/validation/features";

export type ThemedMovie = {
  genres: readonly { id: number }[];
  releaseDate: string | null;
};

/**
 * Whether a movie fits the theme. A movie with no data for a filter the theme uses (no release
 * date) does not fit: when in doubt it is not eligible.
 */
export function matchesTheme(movie: ThemedMovie, theme: Theme): boolean {
  if (
    theme.genres &&
    !theme.genres.some((wanted) => movie.genres.some((g) => g.id === wanted.id))
  ) {
    return false;
  }
  if (theme.decade !== undefined) {
    const year = Number(movie.releaseDate?.slice(0, 4));
    if (!Number.isInteger(year) || year < theme.decade || year > theme.decade + 9) {
      return false;
    }
  }
  return true;
}

/** Whether a movie fits a draw's maximum runtime; a movie with no runtime does not. */
export function fitsMaxRuntime(
  movie: { runtimeMinutes: number | null },
  maxRuntime: number | undefined,
): boolean {
  return (
    maxRuntime === undefined ||
    (movie.runtimeMinutes !== null && movie.runtimeMinutes <= maxRuntime)
  );
}

/** "Anni ’80" for the twentieth century's second half; the short form would be ambiguous elsewhere. */
function decadeLabel(decade: number): string {
  return decade >= 1950 && decade < 2000 ? `Anni ’${decade % 100}` : `Anni ${decade}`;
}

/** The filters in words: "Horror, Thriller · Anni ’80". */
export function themeFilters(theme: Theme): string {
  return [
    theme.genres?.map((genre) => genre.name).join(", "),
    theme.decade === undefined ? undefined : decadeLabel(theme.decade),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** What people read as the theme's title: its name, else the filters. */
export function themeLabel(theme: Theme): string {
  return theme.name ?? themeFilters(theme);
}
