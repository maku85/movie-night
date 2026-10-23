import { describe, expect, it } from "vitest";
import { chooseSchema, drawSchema } from "@/lib/validation/api";

describe("drawSchema", () => {
  it("accepts an empty body and turns an ISO date into a Date", () => {
    expect(drawSchema.parse({})).toEqual({});
    const parsed = drawSchema.parse({ scheduledFor: "2026-03-05T21:00:00+01:00" });
    expect(parsed.scheduledFor?.toISOString()).toBe("2026-03-05T20:00:00.000Z");
    expect(drawSchema.parse({ scheduledFor: "2026-03-05T20:00:00Z" }).scheduledFor).toBeInstanceOf(
      Date,
    );
  });

  it("rejects dates that are not ISO 8601 with an offset", () => {
    for (const scheduledFor of [
      "tomorrow",
      "2026-03-05",
      "2026-03-05T21:00:00",
      1772740800000,
      "",
    ]) {
      expect(drawSchema.safeParse({ scheduledFor }).success, String(scheduledFor)).toBe(false);
    }
  });
});

describe("chooseSchema", () => {
  it("needs a positive integer TMDB id", () => {
    expect(chooseSchema.safeParse({ tmdbId: 157336 }).success).toBe(true);
    for (const tmdbId of [0, -1, 1.5, "157336", null, undefined]) {
      expect(chooseSchema.safeParse({ tmdbId }).success, String(tmdbId)).toBe(false);
    }
  });
});
