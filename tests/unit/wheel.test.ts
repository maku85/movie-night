import { describe, expect, it } from "vitest";
import { pickWinner } from "@/lib/selection/pool";
import { buildGenreWheel, wheelMovieIds, wheelNote } from "@/lib/selection/wheel";

const WESTERN = { id: 37, name: "Western" };
const COMEDY = { id: 35, name: "Commedia" };
const DRAMA = { id: 18, name: "Dramma" };

const movie = (movieId: string, weight: number, ...genres: { id: number; name: string }[]) => ({
  movieId,
  weight,
  genres,
});

/** Every ticket once: how many tickets each movie and each genre wins is its exact odds. */
function wins(pool: Parameters<typeof buildGenreWheel>[0]) {
  const wheel = buildGenreWheel(pool);
  const byMovie: Record<string, number> = {};
  const byGenre: Record<number, number> = {};
  for (let ticket = 0; ticket < wheel.totalTickets; ticket++) {
    const cell = pickWinner(wheel.cells, () => ticket);
    byMovie[cell.movieId] = (byMovie[cell.movieId] ?? 0) + 1;
    byGenre[cell.genreId] = (byGenre[cell.genreId] ?? 0) + 1;
  }
  return { wheel, byMovie, byGenre };
}

describe("buildGenreWheel", () => {
  it("gives every genre the same odds, however many movies it holds", () => {
    const { wheel, byMovie, byGenre } = wins([
      movie("western", 1, WESTERN),
      movie("c1", 1, COMEDY),
      movie("c2", 1, COMEDY),
      movie("c3", 1, COMEDY),
    ]);
    // The lone western gets as many tickets as the three comedies together.
    expect(wheel.totalTickets).toBe(6);
    expect(byGenre).toEqual({ [WESTERN.id]: 3, [COMEDY.id]: 3 });
    expect(byMovie).toEqual({ western: 3, c1: 1, c2: 1, c3: 1 });
  });

  it("keeps the base weights inside a genre", () => {
    const { byMovie, byGenre } = wins([
      movie("western", 1, WESTERN),
      movie("c-double", 2, COMEDY),
      movie("c-single", 1, COMEDY),
    ]);
    expect(byGenre).toEqual({ [WESTERN.id]: 3, [COMEDY.id]: 3 });
    expect(byMovie).toEqual({ western: 3, "c-double": 2, "c-single": 1 });
  });

  it("brings every genre to the least common multiple of the genres' weights", () => {
    const { wheel, byMovie } = wins([
      movie("w1", 2, WESTERN),
      movie("c1", 1, COMEDY),
      movie("c2", 2, COMEDY),
    ]);
    // Genre weights 2 and 3: L = 6, so each genre holds 6 tickets, split 2:4 among the comedies.
    expect(wheel.ticketsPerGenre).toBe(6);
    expect(byMovie).toEqual({ w1: 6, c1: 2, c2: 4 });
  });

  it("puts a movie with several genres in each of them", () => {
    const { byMovie, byGenre } = wins([
      movie("both", 1, WESTERN, COMEDY),
      movie("western", 1, WESTERN),
      movie("comedy", 1, COMEDY),
    ]);
    // P(both) = 1/2 × 1/2 + 1/2 × 1/2 = 1/2; the others 1/4 each.
    expect(byMovie).toEqual({ both: 2, western: 1, comedy: 1 });
    expect(byGenre).toEqual({ [WESTERN.id]: 2, [COMEDY.id]: 2 });
  });

  it("counts a genre listed twice once", () => {
    const { byMovie } = wins([movie("a", 1, COMEDY, COMEDY), movie("b", 1, WESTERN)]);
    expect(byMovie).toEqual({ a: 1, b: 1 });
  });

  it("leaves out a movie with no genre, and an empty wheel has no cells", () => {
    const { wheel } = wins([movie("x", 1), movie("y", 1, DRAMA)]);
    expect(wheelMovieIds(wheel)).toEqual(["y"]);
    expect(buildGenreWheel([movie("x", 1)])).toEqual({
      cells: [],
      genres: [],
      ticketsPerGenre: 0,
      totalTickets: 0,
    });
    expect(buildGenreWheel([])).toMatchObject({ cells: [], totalTickets: 0 });
  });

  it("has a fixed order: by genre id, then movie id", () => {
    const { wheel } = wins([movie("b", 1, WESTERN), movie("a", 1, WESTERN), movie("z", 1, DRAMA)]);
    expect(wheel.cells.map((cell) => [cell.genreId, cell.movieId])).toEqual([
      [DRAMA.id, "z"],
      [WESTERN.id, "a"],
      [WESTERN.id, "b"],
    ]);
  });

  it("fails loudly when the tickets would not fit in a random integer", () => {
    // Coprime weights make the least common multiple their product, which passes 2^48 at 13 genres.
    const primes = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41];
    const pool = primes.map((weight, index) =>
      movie(`m${index}`, weight, { id: index + 1, name: `G${index}` }),
    );
    expect(() => buildGenreWheel(pool)).toThrow(RangeError);
    expect(() => buildGenreWheel(pool.slice(0, 12))).not.toThrow();
  });
});

describe("wheelNote", () => {
  const wheel = {
    genre: WESTERN,
    genres: [
      { ...WESTERN, movies: 1 },
      { ...COMEDY, movies: 3 },
    ],
  };

  it("says which genre came out and how many movies it had", () => {
    expect(wheelNote(wheel)).toBe(
      "Ruota dei generi: è uscito «Western» (1 film in lista), uno di 2 generi con la stessa probabilità.",
    );
    expect(wheelNote({ ...wheel, genre: COMEDY })).toContain("(3 film in lista)");
  });
});
