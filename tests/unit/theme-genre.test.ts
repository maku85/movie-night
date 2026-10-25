import { describe, expect, it } from "vitest";
import { pickThemeGenre } from "@/lib/selection/theme-genre";

const GENRES = [
  { id: 28, name: "Azione" },
  { id: 35, name: "Commedia" },
  { id: 878, name: "Fantascienza" },
  { id: 27, name: "Horror" },
];
const ticketOf = (ticket: number) => (max: number) => ticket % max;

describe("pickThemeGenre", () => {
  it("gives every genre the same chance: every ticket lands on a different one", () => {
    const winners = [0, 1, 2, 3].map((t) => pickThemeGenre(GENRES, [], ticketOf(t)).genre.id);
    expect(winners).toEqual([27, 28, 35, 878]);
  });

  it("keeps the recent genres off the wheel, whatever the ticket", () => {
    const winners = [0, 1, 2, 3].map(
      (t) => pickThemeGenre(GENRES, [28, 878], ticketOf(t)).genre.id,
    );
    expect(winners.every((id) => id !== 28 && id !== 878)).toBe(true);
    const draw = pickThemeGenre(GENRES, [28, 878], ticketOf(0));
    expect(draw.wheel.map((g) => g.id)).toEqual([27, 35]);
    expect(draw.excluded.map((g) => g.id)).toEqual([28, 878]);
  });

  it("puts every genre back when the recent ones cover them all", () => {
    const draw = pickThemeGenre(GENRES, [28, 35, 878, 27], ticketOf(1));
    expect(draw.wheel).toHaveLength(4);
    expect(draw.excluded).toEqual([]);
  });

  it("ignores recent ids that are not genres of the list and duplicates in the list", () => {
    const draw = pickThemeGenre([...GENRES, GENRES[0]], [99999], ticketOf(0));
    expect(draw.wheel).toHaveLength(4);
  });

  it("refuses an empty list and a ticket outside the wheel", () => {
    expect(() => pickThemeGenre([], [], ticketOf(0))).toThrow(RangeError);
    expect(() => pickThemeGenre(GENRES, [], () => 4)).toThrow(RangeError);
  });
});
