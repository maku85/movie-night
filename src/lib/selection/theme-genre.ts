import type { RandomInt } from "./random";

export type ThemeGenre = { id: number; name: string };

export type ThemeGenreDraw = {
  /** The genre drawn. */
  genre: ThemeGenre;
  /** The genres that could have come out, in id order: the wheel the admin sees. */
  wheel: ThemeGenre[];
  /** Recent genres kept off the wheel. Empty when every genre was recent and none could be spared. */
  excluded: ThemeGenre[];
};

/**
 * Draws the genre of the next themed evening: every genre has the same chance, except those of
 * the recent evenings, which sit out. When the recent evenings cover every genre there is nothing
 * to spare, so all of them stay on the wheel. One random integer, one genre; the order is fixed
 * (by id) so a ticket always lands on the same genre.
 */
export function pickThemeGenre(
  genres: readonly ThemeGenre[],
  recentIds: readonly number[],
  randomInt: RandomInt,
): ThemeGenreDraw {
  const all = [...new Map(genres.map((genre) => [genre.id, genre])).values()].sort(
    (a, b) => a.id - b.id,
  );
  if (all.length === 0) {
    throw new RangeError("There are no genres to draw from");
  }
  const recent = new Set(recentIds);
  const spared = all.filter((genre) => !recent.has(genre.id));
  const wheel = spared.length > 0 ? spared : all;
  const ticket = randomInt(wheel.length);
  if (!Number.isInteger(ticket) || ticket < 0 || ticket >= wheel.length) {
    throw new RangeError(
      `Random source returned ${ticket}, expected an integer below ${wheel.length}`,
    );
  }
  return {
    genre: wheel[ticket],
    wheel,
    excluded: spared.length > 0 ? all.filter((genre) => recent.has(genre.id)) : [],
  };
}
