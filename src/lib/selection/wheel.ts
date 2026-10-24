import type { Candidate } from "./pool";

export type WheelGenre = { id: number; name: string };

export type WheelCandidate = Candidate & { genres: readonly WheelGenre[] };

/** One slice of the wheel: a movie inside one of its genres, with its whole-number tickets. */
export type WheelCell = { movieId: string; genreId: number; weight: number };

export type GenreWheel = {
  /** Every (genre, movie) pair, ordered by genre id then movie id, so a ticket always lands on the same cell. */
  cells: WheelCell[];
  /** The genres on the wheel with how many movies each holds. */
  genres: { id: number; name: string; movies: number }[];
  /** Tickets every genre gets: the least common multiple of the genres' total weights. */
  ticketsPerGenre: number;
  totalTickets: number;
};

// `crypto.randomInt` accepts a range below 2^48.
const MAX_TICKETS = 2 ** 48;

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

function lcm(a: number, b: number): number {
  const result = (a / gcd(a, b)) * b;
  if (!Number.isSafeInteger(result)) {
    throw new RangeError("The genre wheel has too many tickets to draw from");
  }
  return result;
}

/**
 * The genre wheel as one pool of whole-number tickets, so a single random integer picks both the
 * genre and the movie. Every genre gets the same number of tickets, `L` (the least common multiple
 * of the genres' total weights): a genre with few movies is as likely as one with many. Inside a
 * genre, a movie gets `weight × L / genre weight`, so the base method's weights still count. A
 * movie in several genres sits in each of them. A movie with no genre cannot be drawn by the wheel.
 */
export function buildGenreWheel(pool: readonly WheelCandidate[]): GenreWheel {
  const byGenre = new Map<number, { name: string; entries: Map<string, number> }>();
  for (const candidate of pool) {
    for (const genre of candidate.genres) {
      const slot = byGenre.get(genre.id) ?? { name: genre.name, entries: new Map() };
      slot.entries.set(candidate.movieId, candidate.weight);
      byGenre.set(genre.id, slot);
    }
  }
  const ordered = [...byGenre.entries()].sort(([a], [b]) => a - b);
  if (ordered.length === 0) {
    return { cells: [], genres: [], ticketsPerGenre: 0, totalTickets: 0 };
  }

  const weightOf = (entries: Map<string, number>) =>
    [...entries.values()].reduce((sum, weight) => sum + weight, 0);
  const ticketsPerGenre = ordered.reduce((acc, [, slot]) => lcm(acc, weightOf(slot.entries)), 1);
  const totalTickets = ticketsPerGenre * ordered.length;
  if (!Number.isSafeInteger(totalTickets) || totalTickets >= MAX_TICKETS) {
    throw new RangeError("The genre wheel has too many tickets to draw from");
  }

  const cells = ordered.flatMap(([genreId, slot]) => {
    const perWeight = ticketsPerGenre / weightOf(slot.entries);
    return [...slot.entries.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([movieId, weight]) => ({ movieId, genreId, weight: weight * perWeight }));
  });
  return {
    cells,
    genres: ordered.map(([id, slot]) => ({ id, name: slot.name, movies: slot.entries.size })),
    ticketsPerGenre,
    totalTickets,
  };
}

/** The movies on the wheel, each once, in cell order. */
export function wheelMovieIds(wheel: GenreWheel): string[] {
  return [...new Set(wheel.cells.map((cell) => cell.movieId))];
}

export type WheelNoteInput = {
  genre: { id: number; name: string };
  genres: readonly { id: number; name: string; movies: number }[];
};

/** How the genre was reached, for the history. Italian, like the other labels in this folder. */
export function wheelNote(wheel: WheelNoteInput): string {
  const inGenre = wheel.genres.find((genre) => genre.id === wheel.genre.id)?.movies ?? 1;
  const movies = inGenre === 1 ? "1 film" : `${inGenre} film`;
  return `Ruota dei generi: è uscito «${wheel.genre.name}» (${movies} in lista), uno di ${wheel.genres.length} generi con la stessa probabilità.`;
}
