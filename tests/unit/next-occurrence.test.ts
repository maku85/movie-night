import { describe, expect, it } from "vitest";
import { nextOccurrence } from "@/lib/scheduling/next-occurrence";

const THURSDAY = 4;
const rome = (dayOfWeek: number, time: string) => ({ dayOfWeek, time, timeZone: "Europe/Rome" });
const at = (iso: string) => nextOccurrence(rome(THURSDAY, "21:00"), new Date(iso)).toISOString();

describe("nextOccurrence", () => {
  it("is 21:00 on the wall clock in winter (UTC+1)", () => {
    expect(at("2026-01-12T10:00:00Z")).toBe("2026-01-15T20:00:00.000Z");
  });

  it("is 21:00 on the wall clock in summer (UTC+2)", () => {
    expect(at("2026-07-13T10:00:00Z")).toBe("2026-07-16T19:00:00.000Z");
  });

  it("uses the same day when the time has not passed yet", () => {
    expect(at("2026-01-15T10:00:00Z")).toBe("2026-01-15T20:00:00.000Z");
  });

  it("moves to next week once the time has passed", () => {
    expect(at("2026-01-15T21:00:00Z")).toBe("2026-01-22T20:00:00.000Z");
  });

  it("is strictly after now: at the exact instant it takes next week", () => {
    expect(at("2026-01-15T20:00:00Z")).toBe("2026-01-22T20:00:00.000Z");
    expect(at("2026-01-15T19:59:59Z")).toBe("2026-01-15T20:00:00.000Z");
  });

  it("keeps 21:00 on the wall clock across the spring change (29 March 2026)", () => {
    expect(at("2026-03-23T10:00:00Z")).toBe("2026-03-26T20:00:00.000Z"); // CET
    expect(at("2026-03-27T10:00:00Z")).toBe("2026-04-02T19:00:00.000Z"); // CEST
  });

  it("keeps 21:00 on the wall clock across the autumn change (25 October 2026)", () => {
    expect(at("2026-10-19T10:00:00Z")).toBe("2026-10-22T19:00:00.000Z"); // CEST
    expect(at("2026-10-23T10:00:00Z")).toBe("2026-10-29T20:00:00.000Z"); // CET
  });

  it("moves a time that does not exist forward (02:30 on the day the clocks jump)", () => {
    const result = nextOccurrence(rome(7, "02:30"), new Date("2026-03-27T10:00:00Z"));
    expect(result.toISOString()).toBe("2026-03-29T01:30:00.000Z"); // 03:30 CEST
  });

  it("takes the first of two identical times (02:30 on the day the clocks go back)", () => {
    const result = nextOccurrence(rome(7, "02:30"), new Date("2026-10-23T10:00:00Z"));
    expect(result.toISOString()).toBe("2026-10-25T00:30:00.000Z"); // 02:30 CEST
  });

  it("reasons in local days, not UTC days", () => {
    const monday = rome(1, "00:30");
    // Sunday 23:00 in Rome is still Sunday: Monday 00:30 is an hour and a half away.
    expect(nextOccurrence(monday, new Date("2026-01-11T22:00:00Z")).toISOString()).toBe(
      "2026-01-11T23:30:00.000Z",
    );
    // Monday 00:45 in Rome has passed 00:30: next Monday.
    expect(nextOccurrence(monday, new Date("2026-01-11T23:45:00Z")).toISOString()).toBe(
      "2026-01-18T23:30:00.000Z",
    );
  });

  it("uses the time zone it is given", () => {
    const ny = nextOccurrence(
      { dayOfWeek: THURSDAY, time: "21:00", timeZone: "America/New_York" },
      new Date("2026-01-12T10:00:00Z"),
    );
    expect(ny.toISOString()).toBe("2026-01-16T02:00:00.000Z"); // 21:00 EST
  });

  it("accepts seconds in the time", () => {
    expect(
      nextOccurrence(rome(THURSDAY, "21:00:00"), new Date("2026-01-12T10:00:00Z")).toISOString(),
    ).toBe("2026-01-15T20:00:00.000Z");
  });

  it("always lands after now, within a week, whatever the moment", () => {
    const start = new Date("2026-03-01T00:00:00Z").getTime();
    for (let i = 0; i < 24 * 90; i += 7) {
      const now = new Date(start + i * 3_600_000);
      const next = nextOccurrence(rome(THURSDAY, "21:00"), now);
      expect(next.getTime()).toBeGreaterThan(now.getTime());
      expect(next.getTime() - now.getTime()).toBeLessThanOrEqual(7 * 24 * 3_600_000);
    }
  });

  it("rejects a day outside 1-7", () => {
    expect(() => nextOccurrence(rome(0, "21:00"), new Date())).toThrow(RangeError);
    expect(() => nextOccurrence(rome(8, "21:00"), new Date())).toThrow(RangeError);
  });
});
