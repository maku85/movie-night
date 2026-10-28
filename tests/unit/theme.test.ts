import { describe, expect, it } from "vitest";
import { auditDetails } from "@/lib/audit-actions";
import { fitsMaxRuntime, matchesTheme, themeFilters, themeLabel } from "@/lib/selection/theme";
import { storedThemeSchema, type Theme, themeSchema } from "@/lib/validation/features";

const HORROR = { id: 27, name: "Horror" };
const THRILLER = { id: 53, name: "Thriller" };
const COMEDY = { id: 35, name: "Commedia" };

function movie(genres: { id: number }[], releaseDate: string | null) {
  return { genres, releaseDate };
}

describe("matchesTheme", () => {
  const cases: [string, Theme, ReturnType<typeof movie>, boolean][] = [
    ["a genre the movie has", { genres: [HORROR] }, movie([HORROR], null), true],
    ["a genre the movie lacks", { genres: [HORROR] }, movie([COMEDY], null), false],
    ["one of several genres", { genres: [HORROR, THRILLER] }, movie([THRILLER], null), true],
    ["no genres at all", { genres: [HORROR] }, movie([], null), false],
    ["first year of the decade", { decade: 1980 }, movie([], "1980-01-01"), true],
    ["last year of the decade", { decade: 1980 }, movie([], "1989-12-31"), true],
    ["the year before", { decade: 1980 }, movie([], "1979-12-31"), false],
    ["the year after", { decade: 1980 }, movie([], "1990-01-01"), false],
    ["no release date", { decade: 1980 }, movie([], null), false],
    ["an empty release date", { decade: 1980 }, movie([], ""), false],
    ["every filter met", { genres: [HORROR], decade: 1980 }, movie([HORROR], "1984-05-01"), true],
    [
      "one filter missed out of two",
      { genres: [HORROR], decade: 1980 },
      movie([HORROR], "1994-05-01"),
      false,
    ],
    [
      "a filter the theme does not use is not checked",
      { genres: [HORROR] },
      movie([HORROR], null),
      true,
    ],
  ];

  it.each(cases)("%s", (_name, theme, candidate, expected) => {
    expect(matchesTheme(candidate, theme)).toBe(expected);
  });
});

describe("fitsMaxRuntime", () => {
  it.each([
    ["no maximum", undefined, 300, true],
    ["no maximum and no runtime", undefined, null, true],
    ["exactly the maximum", 90, 90, true],
    ["one minute over", 90, 91, false],
    ["no runtime", 90, null, false],
  ] as const)("%s", (_name, maxRuntime, runtimeMinutes, expected) => {
    expect(fitsMaxRuntime({ runtimeMinutes }, maxRuntime)).toBe(expected);
  });
});

describe("theme wording", () => {
  it("shows the name as the title and the filters under it", () => {
    const theme: Theme = { name: "Notte horror", genres: [HORROR, THRILLER], decade: 1980 };
    expect(themeLabel(theme)).toBe("Notte horror");
    expect(themeFilters(theme)).toBe("Horror, Thriller · Anni ’80");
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
    // Recorded before the runtime left the theme.
    expect(
      auditDetails("theme.announced", { theme: { decade: 1980, maxRuntime: 90 } }, format),
    ).toEqual([{ label: "Tema", value: "Anni ’80" }]);
  });
});

describe("themeSchema", () => {
  it("needs at least one filter, a name is not enough", () => {
    expect(themeSchema.safeParse({}).success).toBe(false);
    expect(themeSchema.safeParse({ name: "Notte horror" }).success).toBe(false);
    expect(themeSchema.safeParse({ name: "Notte horror", decade: 1980 }).success).toBe(true);
  });

  it("accepts only whole decades and up to five genres", () => {
    expect(themeSchema.safeParse({ decade: 1985 }).success).toBe(false);
    expect(themeSchema.safeParse({ decade: 1890 }).success).toBe(false);
    expect(themeSchema.safeParse({ decade: 2030 }).success).toBe(false);
    const genre = (id: number) => ({ id, name: `G${id}` });
    expect(themeSchema.safeParse({ genres: [1, 2, 3, 4, 5].map(genre) }).success).toBe(true);
    expect(themeSchema.safeParse({ genres: [1, 2, 3, 4, 5, 6].map(genre) }).success).toBe(false);
    expect(themeSchema.safeParse({ genres: [] }).success).toBe(false);
  });

  it("no longer takes a maximum runtime: it belongs to the draw", () => {
    expect(themeSchema.safeParse({ decade: 1980, maxRuntime: 90 }).success).toBe(false);
    expect(themeSchema.safeParse({ maxRuntime: 90 }).success).toBe(false);
  });

  it("reads a stored theme that still has the old runtime, without it", () => {
    expect(storedThemeSchema.parse({ decade: 1980, maxRuntime: 90 })).toEqual({ decade: 1980 });
    expect(storedThemeSchema.safeParse({ maxRuntime: 90 }).success).toBe(false);
    expect(storedThemeSchema.safeParse({ decade: 1980, extra: 1 }).success).toBe(false);
  });

  it("rejects unknown keys and trims the name", () => {
    expect(themeSchema.safeParse({ decade: 1980, extra: 1 }).success).toBe(false);
    expect(themeSchema.parse({ name: "  Notte  ", decade: 1980 }).name).toBe("Notte");
    expect(themeSchema.safeParse({ name: "x".repeat(61), decade: 1980 }).success).toBe(false);
  });
});
