import { describe, expect, it } from "vitest";
import {
  buildMemberDraw,
  memberDrawMovieIds,
  memberDrawNote,
  nextLap,
} from "@/lib/selection/member-draw";
import { pickWinner } from "@/lib/selection/pool";

const ANNA = { id: "a", name: "Anna" };
const BRUNO = { id: "b", name: "Bruno" };
const CARLA = { id: "c", name: "Carla" };

const movie = (movieId: string, ...proposers: { id: string; name: string }[]) => ({
  movieId,
  weight: proposers.length,
  proposers,
});

/** Every ticket once: how many tickets each member and each movie wins is its exact odds. */
function wins(pool: Parameters<typeof buildMemberDraw>[0], lap: string[] = []) {
  const draw = buildMemberDraw(pool, lap);
  const byMovie: Record<string, number> = {};
  const byMember: Record<string, number> = {};
  for (let ticket = 0; ticket < draw.totalTickets; ticket++) {
    const cell = pickWinner(draw.cells, () => ticket);
    byMovie[cell.movieId] = (byMovie[cell.movieId] ?? 0) + 1;
    byMember[cell.memberId] = (byMember[cell.memberId] ?? 0) + 1;
  }
  return { draw, byMovie, byMember };
}

describe("buildMemberDraw", () => {
  it("gives every member the same odds, however many movies they proposed", () => {
    const { draw, byMovie, byMember } = wins([
      movie("m1", ANNA),
      movie("m2", BRUNO),
      movie("m3", BRUNO),
      movie("m4", BRUNO),
    ]);
    // Anna's lone movie has the odds of Bruno's three together; Bruno's split evenly.
    expect(draw.totalTickets).toBe(6);
    expect(byMember).toEqual({ a: 3, b: 3 });
    expect(byMovie).toEqual({ m1: 3, m2: 1, m3: 1, m4: 1 });
  });

  it("ignores the base weights: inside a member every movie weighs the same", () => {
    const { byMovie } = wins([movie("shared", ANNA, BRUNO), movie("only-anna", ANNA)]);
    // Anna: shared 1/2, only-anna 1/2. Bruno: shared 1. P(shared) = 1/4 + 1/2.
    expect(byMovie).toEqual({ shared: 3, "only-anna": 1 });
  });

  it("brings every member to the least common multiple of the movie counts", () => {
    const { draw, byMovie } = wins([
      movie("a1", ANNA),
      movie("a2", ANNA),
      movie("b1", BRUNO),
      movie("b2", BRUNO),
      movie("b3", BRUNO),
    ]);
    // Counts 2 and 3: L = 6, so each member holds 6 tickets, split 3:3 and 2:2:2.
    expect(draw.ticketsPerMember).toBe(6);
    expect(byMovie).toEqual({ a1: 3, a2: 3, b1: 2, b2: 2, b3: 2 });
  });

  it("leaves out the members already drawn in this round", () => {
    const pool = [movie("m1", ANNA), movie("m2", BRUNO), movie("m3", CARLA)];
    const { draw, byMovie } = wins(pool, ["a"]);
    expect(draw.restarted).toBe(false);
    expect(draw.members.map((m) => m.id)).toEqual(["b", "c"]);
    expect(byMovie).toEqual({ m2: 1, m3: 1 });
  });

  it("starts a new round, with everyone, when nobody is left", () => {
    const pool = [movie("m1", ANNA), movie("m2", BRUNO)];
    const { draw, byMember } = wins(pool, ["a", "b"]);
    expect(draw.restarted).toBe(true);
    expect(byMember).toEqual({ a: 1, b: 1 });
  });

  it("ignores a drawn member who has no eligible movie any more, and lets a new member in", () => {
    const pool = [movie("m1", ANNA), movie("m2", BRUNO)];
    // "gone" left the group; Anna and Bruno are both still waiting.
    expect(wins(pool, ["gone"]).draw.restarted).toBe(false);
    expect(wins(pool, ["gone"]).byMember).toEqual({ a: 1, b: 1 });
    // Carla joined during the round: she is the only one left.
    expect(wins([...pool, movie("m3", CARLA)], ["a", "b"]).byMember).toEqual({ c: 1 });
  });

  it("has a fixed order: by member id, then movie id", () => {
    const { draw } = wins([movie("z", BRUNO), movie("y", BRUNO), movie("x", ANNA)]);
    expect(draw.cells.map((cell) => [cell.memberId, cell.movieId])).toEqual([
      ["a", "x"],
      ["b", "y"],
      ["b", "z"],
    ]);
  });

  it("counts a member listed twice on a movie once", () => {
    const { byMovie } = wins([movie("m1", ANNA, ANNA), movie("m2", BRUNO)]);
    expect(byMovie).toEqual({ m1: 1, m2: 1 });
  });

  it("is empty when nobody proposed anything", () => {
    expect(buildMemberDraw([], [])).toEqual({
      cells: [],
      members: [],
      restarted: false,
      ticketsPerMember: 0,
      totalTickets: 0,
    });
  });

  it("fails loudly when the tickets would not fit in a random integer", () => {
    // Coprime movie counts make the least common multiple their product, which passes 2^48 at 13 members.
    const counts = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41];
    const pool = counts.flatMap((count, index) =>
      Array.from({ length: count }, (_, n) =>
        movie(`m${index}-${n}`, { id: `u${String(index).padStart(2, "0")}`, name: `U${index}` }),
      ),
    );
    expect(() => buildMemberDraw(pool, [])).toThrow(RangeError);
    const fewer = counts
      .slice(0, 12)
      .flatMap((count, index) =>
        Array.from({ length: count }, (_, n) =>
          movie(`m${index}-${n}`, { id: `u${String(index).padStart(2, "0")}`, name: `U${index}` }),
        ),
      );
    expect(() => buildMemberDraw(fewer, [])).not.toThrow();
  });
});

describe("nextLap", () => {
  const pool = [movie("m1", ANNA), movie("m2", BRUNO), movie("m3", CARLA)];

  it("adds the member drawn to the round", () => {
    expect(nextLap(["a"], buildMemberDraw(pool, ["a"]), "b")).toEqual(["a", "b"]);
  });

  it("starts the round again from the member drawn when a new round began", () => {
    expect(nextLap(["a", "b", "c"], buildMemberDraw(pool, ["a", "b", "c"]), "b")).toEqual(["b"]);
  });
});

describe("memberDrawMovieIds", () => {
  it("lists each movie once, even when two members proposed it", () => {
    const draw = buildMemberDraw([movie("m1", ANNA, BRUNO), movie("m2", ANNA)], []);
    expect(memberDrawMovieIds(draw)).toEqual(["m1", "m2"]);
  });
});

describe("memberDrawNote", () => {
  const base = {
    member: ANNA,
    movies: 3,
    round: [
      { ...ANNA, movies: 3 },
      { ...BRUNO, movies: 1 },
    ],
    restarted: false,
  };

  it("says who came out, how many movies they had and how many were in the round", () => {
    expect(memberDrawNote(base)).toBe(
      "Estrazione del partecipante: è uscito «Anna» (3 film in lista), tra 2 persone ancora nel giro con la stessa probabilità.",
    );
  });

  it("says when the second draw was forced and when a new round began", () => {
    const note = memberDrawNote({ ...base, member: BRUNO, movies: 1, restarted: true });
    expect(note).toContain("(1 film in lista)");
    expect(note).toContain("Nuovo giro: erano già usciti tutti.");
    expect(note).toContain("Aveva un solo film, quindi la seconda estrazione era obbligata.");
  });
});
