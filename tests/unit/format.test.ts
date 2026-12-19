import { describe, expect, it } from "vitest";
import {
  countryName,
  formatMonth,
  formatRuntime,
  formatVote,
  initialsOf,
  isUpcoming,
  joinNames,
  languageName,
  memberCountLabel,
  plotOf,
  proposersLabel,
  proposersSummary,
  ratingLabel,
  releaseYear,
  ticketParts,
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

  it("counts the proposers an anonymous group does not name", () => {
    expect(proposersLabel([], "a", 1)).toBe("Proposto da un membro");
    expect(proposersLabel([], "a", 2)).toBe("Proposto da 2 membri");
    expect(proposersLabel([anna], "a", 1)).toBe("Proposto da te e un altro membro");
    expect(proposersLabel([anna], "a", 3)).toBe("Proposto da te e altri 3 membri");
  });
});

describe("ticketParts", () => {
  it("splits the date in the group's time zone", () => {
    // 20:00 UTC is 21:00 in Rome in March, before daylight saving time starts.
    expect(ticketParts(new Date("2026-03-05T20:00:00Z"), "Europe/Rome")).toEqual({
      weekday: "giovedì",
      day: "5",
      month: "marzo",
      year: "2026",
      time: "21:00",
    });
  });

  it("uses the Rome day when UTC is still on the previous one", () => {
    expect(ticketParts(new Date("2026-03-05T23:30:00Z"), "Europe/Rome")).toMatchObject({
      weekday: "venerdì",
      day: "6",
      time: "00:30",
    });
  });

  it("follows the group's own time zone, not Rome", () => {
    expect(ticketParts(new Date("2026-03-05T20:00:00Z"), "America/New_York")).toMatchObject({
      weekday: "giovedì",
      day: "5",
      time: "15:00",
    });
  });
});

describe("isUpcoming", () => {
  const now = new Date("2026-03-05T12:00:00Z");

  it("is true while the date is ahead and false once it has passed", () => {
    expect(isUpcoming(new Date("2026-03-06T20:00:00Z"), now)).toBe(true);
    expect(isUpcoming(new Date("2026-03-01T20:00:00Z"), now)).toBe(false);
  });
});

describe("formatMonth", () => {
  it("names the month and the year", () => {
    expect(formatMonth(new Date("2026-03-05T20:00:00Z"), "Europe/Rome")).toBe("marzo 2026");
  });
});

describe("initialsOf", () => {
  it.each([
    ["Anna Rossi", "AR"],
    ["mauro", "M"],
    ["  Maria  Grazia  Verdi ", "MV"],
    ["", "?"],
  ])("%j gives %j", (name, initials) => {
    expect(initialsOf(name)).toBe(initials);
  });
});

describe("memberCountLabel", () => {
  it("uses the singular for one member", () => {
    expect(memberCountLabel(1)).toBe("1 membro");
    expect(memberCountLabel(0)).toBe("0 membri");
    expect(memberCountLabel(12)).toBe("12 membri");
  });
});

describe("proposersSummary", () => {
  const anna = { profileId: "a", displayName: "Anna" };
  const marco = { profileId: "m", displayName: "Marco" };
  const luca = { profileId: "l", displayName: "Luca" };

  it("puts the viewer first and collapses long lists", () => {
    expect(proposersSummary([], "a")).toBeNull();
    expect(proposersSummary([anna], "a")).toBe("Tu");
    expect(proposersSummary([marco, anna], "a")).toBe("Tu e Marco");
    expect(proposersSummary([anna, marco, luca], "a")).toBe("Tu e altri 2");
    expect(proposersSummary([anna, marco], "x")).toBe("Anna e Marco");
    expect(proposersSummary([anna, marco, luca], "x")).toBe("Anna e altri 2");
    expect(proposersSummary([anna], "x")).toBe("Anna");
  });

  it("counts the proposers an anonymous group does not name", () => {
    expect(proposersSummary([], "a", 1)).toBe("1 membro");
    expect(proposersSummary([], "a", 3)).toBe("3 membri");
    expect(proposersSummary([anna], "a", 1)).toBe("Tu e un altro");
    expect(proposersSummary([anna], "a", 2)).toBe("Tu e altri 2");
  });
});

describe("countryName and languageName", () => {
  it("name codes in Italian", () => {
    expect(countryName("US")).toBe("Stati Uniti");
    expect(countryName("gb")).toBe("Regno Unito");
    expect(languageName("en")).toBe("inglese");
  });
});

describe("ratingLabel", () => {
  it("rounds to one decimal and counts the votes", () => {
    expect(ratingLabel(8.491, 39000)).toBe("8,5/10 · 39.000 voti");
    expect(ratingLabel(7, 1)).toBe("7/10 · 1 voto");
  });

  it("is null while nobody has voted", () => {
    expect(ratingLabel(null, 0)).toBeNull();
    expect(ratingLabel(0, 0)).toBeNull();
  });
});

describe("formatVote", () => {
  it("shows one decimal with a comma, or nothing without a vote", () => {
    expect(formatVote(8.491)).toBe("8,5");
    expect(formatVote(7)).toBe("7");
    expect(formatVote(null)).toBeNull();
    expect(formatVote(0)).toBeNull();
  });
});

describe("plotOf", () => {
  it("prefers the Italian plot, then the English one marked as such", () => {
    expect(plotOf("Trama", "Plot")).toEqual({ text: "Trama", english: false });
    expect(plotOf("", "Plot")).toEqual({ text: "Plot", english: true });
    expect(plotOf("  ", "Plot")).toEqual({ text: "Plot", english: true });
  });

  it("is null when there is neither", () => {
    expect(plotOf("", null)).toBeNull();
    expect(plotOf("", undefined)).toBeNull();
    expect(plotOf("", "  ")).toBeNull();
  });
});
