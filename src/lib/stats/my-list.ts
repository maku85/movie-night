export type MyListMovie = {
  runtimeMinutes: number | null;
  genres: readonly { id: number; name: string }[];
};

export type MyListStats = {
  /** Movies on the list now. */
  movies: number;
  /** Watched screenings whose movie the person proposed (frozen proposers). */
  watched: number;
  totalMinutes: number;
  withoutRuntime: number;
  /** Mean over the movies with a runtime; null with none. */
  averageMinutes: number | null;
  /** Genres of the list, most frequent first. A movie with several genres counts in each. */
  genres: { id: number; name: string; films: number }[];
};

/** The numbers about one person's list, from rows already read. Pure, so it is tested with small inputs. */
export function computeMyListStats(movies: readonly MyListMovie[], watched: number): MyListStats {
  let totalMinutes = 0;
  let withRuntime = 0;
  const genres = new Map<number, { name: string; films: number }>();
  for (const movie of movies) {
    if (movie.runtimeMinutes && movie.runtimeMinutes > 0) {
      totalMinutes += movie.runtimeMinutes;
      withRuntime += 1;
    }
    for (const genre of movie.genres) {
      const entry = genres.get(genre.id) ?? { name: genre.name, films: 0 };
      entry.films += 1;
      genres.set(genre.id, entry);
    }
  }
  return {
    movies: movies.length,
    watched,
    totalMinutes,
    withoutRuntime: movies.length - withRuntime,
    averageMinutes: withRuntime === 0 ? null : Math.round(totalMinutes / withRuntime),
    genres: [...genres.entries()]
      .map(([id, { name, films }]) => ({ id, name, films }))
      .sort((a, b) => b.films - a.films || a.name.localeCompare(b.name, "it")),
  };
}
