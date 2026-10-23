import { describe, expect, it } from "vitest";
import {
  formatRuntime,
  joinNames,
  proposersLabel,
  releaseYear,
  screeningDateLabel,
} from "@/lib/format";

describe("formatRuntime", () => {
  it.each([
    [169, "2 h 49 min"],
    [120, "2 h"],
    [45, "45 min"],
    [0, null],
    [null, null],
    [undefined, null],
  ])("%s -> %s", (minutes, expected) => {
    expect(formatRuntime(minutes)).toBe(expected);
  });
});

describe("releaseYear", () => {
  it("takes the year from a date", () => {
    expect(releaseYear("2014-11-04")).toBe("2014");
    expect(releaseYear(null)).toBeNull();
    expect(releaseYear("")).toBeNull();
  });
});

describe("joinNames", () => {
  it.each([
    [[], ""],
    [["Anna"], "Anna"],
    [["Anna", "Marco"], "Anna e Marco"],
    [["Anna", "Marco", "Luca"], "Anna, Marco e Luca"],
  ])("%j -> %s", (names, expected) => {
    expect(joinNames(names)).toBe(expected);
  });
});

describe("proposersLabel", () => {
  const anna = { profileId: "a", displayName: "Anna" };
  const marco = { profileId: "m", displayName: "Marco" };

  it("says nothing when nobody proposed the movie", () => {
    expect(proposersLabel([], "a")).toBeNull();
  });

  it("puts the viewer first as 'te'", () => {
    expect(proposersLabel([anna], "a")).toBe("Proposto da te");
    expect(proposersLabel([marco, anna], "a")).toBe("Proposto da te e Marco");
    expect(proposersLabel([anna, marco], "x")).toBe("Proposto da Anna e Marco");
  });
});

describe("screeningDateLabel", () => {
  const now = new Date("2026-03-05T12:00:00Z");

  it("says next while the date is ahead", () => {
    expect(screeningDateLabel(new Date("2026-03-06T20:00:00Z"), now)).toMatch(
      /^Prossima proiezione:/,
    );
  });

  it("does not say next once the date has passed", () => {
    expect(screeningDateLabel(new Date("2026-03-01T20:00:00Z"), now)).toMatch(
      /^Proiezione prevista:/,
    );
  });

  it("asks for a date when there is none", () => {
    expect(screeningDateLabel(null, now)).toBe("Data della proiezione da definire");
  });
});
