import { describe, expect, it } from "vitest";
import { auditDetails } from "@/lib/audit-actions";
import { matchesTheme, themeFilters, themeLabel } from "@/lib/selection/theme";
import { type Theme, themeSchema } from "@/lib/validation/features";

const HORROR = { id: 27, name: "Horror" };
const THRILLER = { id: 53, name: "Thriller" };
const COMEDY = { id: 35, name: "Commedia" };

function movie(
  genres: { id: number }[],
  releaseDate: string | null,
  runtimeMinutes: number | null,
) {
  return { genres, releaseDate, runtimeMinutes };
}

describe("matchesTheme", () => {
  const cases: [string, Theme, ReturnType<typeof movie>, boolean][] = [
    ["a genre the movie has", { genres: [HORROR] }, movie([HORROR], null, null), true],
    ["a genre the movie lacks", { genres: [HORROR] }, movie([COMEDY], null, null), false],
    ["one of several genres", { genres: [HORROR, THRILLER] }, movie([THRILLER], null, null), true],
    ["no genres at all", { genres: [HORROR] }, movie([], null, null), false],
    ["first year of the decade", { decade: 1980 }, movie([], "1980-01-01", null), true],
    ["last year of the decade", { decade: 1980 }, movie([], "1989-12-31", null), true],
    ["the year before", { decade: 1980 }, movie([], "1979-12-31", null), false],
    ["the year after", { decade: 1980 }, movie([], "1990-01-01", null), false],
    ["no release date", { decade: 1980 }, movie([], null, null), false],
    ["an empty release date", { decade: 1980 }, movie([], "", null), false],
    ["exactly the maximum runtime", { maxRuntime: 90 }, movie([], null, 90), true],
    ["one minute over", { maxRuntime: 90 }, movie([], null, 91), false],
    ["no runtime", { maxRuntime: 90 }, movie([], null, null), false],
    [
      "every filter met",
      { genres: [HORROR], decade: 1980, maxRuntime: 100 },
      movie([HORROR], "1984-05-01", 95),
      true,
    ],
    [
      "one filter missed out of three",
      { genres: [HORROR], decade: 1980, maxRuntime: 100 },
      movie([HORROR], "1984-05-01", 120),
      false,
    ],
    [
      "a filter the theme does not use is not checked",
      { genres: [HORROR] },
      movie([HORROR], null, null),
      true,
    ],
  ];

  it.each(cases)("%s", (_name, theme, candidate, expected) => {
    expect(matchesTheme(candidate, theme)).toBe(expected);
  });
});

describe("theme wording", () => {
  it("shows the name as the title and the filters under it", () => {
    const theme: Theme = { name: "Notte horror", genres: [HORROR, THRILLER], maxRuntime: 100 };
    expect(themeLabel(theme)).toBe("Notte horror");
    expect(themeFilters(theme)).toBe("Horror, Thriller · Fino a 100 min");
  });

  it("uses the filters as the title when there is no name", () => {
    expect(themeLabel({ decade: 1980 })).toBe("Anni ’80");
  });

  it("writes the decade in full where the short form would be ambiguous", () => {
    expect(themeFilters({ decade: 1950 })).toBe("Anni ’50");
    expect(themeFilters({ decade: 2000 })).toBe("Anni 2000");
    expect(themeFilters({ decade: 2020 })).toBe("Anni 2020");
    expect(themeFilters({ decade: 1930 })).toBe("Anni 1930");
  });

  it("is read in the audit log", () => {
    const format = { dateTime: String, weekday: String };
    expect(auditDetails("theme.announced", { theme: { decade: 1980 } }, format)).toEqual([
      { label: "Tema", value: "Anni ’80" },
    ]);
    expect(auditDetails("theme.announced", { theme: "junk" }, format)).toEqual([]);
  });
});

describe("themeSchema", () => {
  it("needs at least one filter, a name is not enough", () => {
    expect(themeSchema.safeParse({}).success).toBe(false);
    expect(themeSchema.safeParse({ name: "Notte horror" }).success).toBe(false);
    expect(themeSchema.safeParse({ name: "Notte horror", decade: 1980 }).success).toBe(true);
  });

  it("accepts only whole decades, a sane runtime and up to five genres", () => {
    expect(themeSchema.safeParse({ decade: 1985 }).success).toBe(false);
    expect(themeSchema.safeParse({ decade: 1890 }).success).toBe(false);
    expect(themeSchema.safeParse({ decade: 2030 }).success).toBe(false);
    expect(themeSchema.safeParse({ maxRuntime: 10 }).success).toBe(false);
    expect(themeSchema.safeParse({ maxRuntime: 601 }).success).toBe(false);
    const genre = (id: number) => ({ id, name: `G${id}` });
    expect(themeSchema.safeParse({ genres: [1, 2, 3, 4, 5].map(genre) }).success).toBe(true);
    expect(themeSchema.safeParse({ genres: [1, 2, 3, 4, 5, 6].map(genre) }).success).toBe(false);
    expect(themeSchema.safeParse({ genres: [] }).success).toBe(false);
  });

  it("rejects unknown keys and trims the name", () => {
    expect(themeSchema.safeParse({ decade: 1980, extra: 1 }).success).toBe(false);
    expect(themeSchema.parse({ name: "  Notte  ", decade: 1980 }).name).toBe("Notte");
    expect(themeSchema.safeParse({ name: "x".repeat(61), decade: 1980 }).success).toBe(false);
  });
});
