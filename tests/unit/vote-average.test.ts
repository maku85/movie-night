import { describe, expect, it } from "vitest";
import { MIN_VOTES_FOR_AVERAGE, voteAverageOrNull } from "@/lib/tmdb/normalize";

describe("voteAverageOrNull", () => {
  it("hides an average based on too few votes", () => {
    expect(voteAverageOrNull(10, 3)).toBeNull();
    expect(voteAverageOrNull(10, MIN_VOTES_FOR_AVERAGE - 1)).toBeNull();
  });

  it("keeps the average once there are enough votes", () => {
    expect(voteAverageOrNull(7.4, MIN_VOTES_FOR_AVERAGE)).toBe(7.4);
  });

  it("treats a zero average and missing values as unknown", () => {
    expect(voteAverageOrNull(0, 500)).toBeNull();
    expect(voteAverageOrNull(null, 500)).toBeNull();
    expect(voteAverageOrNull(8, undefined)).toBeNull();
  });
});
