import { describe, expect, it } from "vitest";
import { formatRuntime, releaseYear } from "@/lib/format";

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
