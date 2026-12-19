import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, WEEKDAYS } from "@/lib/format";
import {
  dateToLocalInput,
  isLocalDateTime,
  localDateTimeToDate,
} from "@/lib/scheduling/local-time";

const ROME = "Europe/Rome";

describe("localDateTimeToDate", () => {
  it("reads the wall-clock time in the given zone, winter and summer", () => {
    expect(localDateTimeToDate("2026-01-15T21:00", ROME).toISOString()).toBe(
      "2026-01-15T20:00:00.000Z",
    );
    expect(localDateTimeToDate("2026-07-16T21:00", ROME).toISOString()).toBe(
      "2026-07-16T19:00:00.000Z",
    );
  });

  it("moves a time that does not exist forward, and takes the first of two identical ones", () => {
    expect(localDateTimeToDate("2026-03-29T02:30", ROME).toISOString()).toBe(
      "2026-03-29T01:30:00.000Z",
    );
    expect(localDateTimeToDate("2026-10-25T02:30", ROME).toISOString()).toBe(
      "2026-10-25T00:30:00.000Z",
    );
  });

  it("uses another zone when asked", () => {
    expect(localDateTimeToDate("2026-01-15T21:00", "America/New_York").toISOString()).toBe(
      "2026-01-16T02:00:00.000Z",
    );
  });

  it("refuses anything that is not a real local date and time", () => {
    for (const value of [
      "",
      "2026-03-05",
      "2026-03-05 21:00",
      "2026-02-30T21:00",
      "2026-03-05T25:00",
      "2026-03-05T21:00:00Z",
    ]) {
      expect(isLocalDateTime(value), value).toBe(false);
      expect(() => localDateTimeToDate(value, ROME), value).toThrow(RangeError);
    }
  });
});

describe("dateToLocalInput", () => {
  it("is the inverse for any normal time", () => {
    for (const local of ["2026-01-15T21:00", "2026-07-16T19:30", "2026-12-31T23:59"]) {
      expect(dateToLocalInput(localDateTimeToDate(local, ROME), ROME)).toBe(local);
    }
  });
});

describe("date formatting", () => {
  it("shows Rome time whatever the server's zone", () => {
    const date = new Date("2026-03-05T20:00:00Z");
    expect(formatDateTime(date, "Europe/Rome")).toContain("21:00");
    expect(formatDateTime(date, "Europe/Rome")).toContain("giovedì");
    expect(formatDate(date, "Europe/Rome")).toContain("2026");
    expect(formatDateTime(new Date("2026-07-16T19:00:00Z"), "Europe/Rome")).toContain("21:00");
  });

  it("names the seven days starting from Monday, as the settings count them", () => {
    expect(WEEKDAYS).toHaveLength(7);
    expect(WEEKDAYS[0]).toBe("Lunedì");
    expect(WEEKDAYS[3]).toBe("Giovedì");
  });
});
