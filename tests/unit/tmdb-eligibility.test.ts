import { describe, expect, it } from "vitest";
import { mapLimit } from "@/lib/concurrency";
import { allowedMonetizationTypes, evaluateEligibility } from "@/lib/tmdb/eligibility";
import type { Offer } from "@/lib/tmdb/types";

const netflix = new Set([8]);
const offer = (providerId: number, monetizationType: Offer["monetizationType"]): Offer => ({
  providerId,
  monetizationType,
});
const base = {
  providerIds: netflix,
  allowedTypes: allowedMonetizationTypes(false),
  watched: false,
  active: false,
};

describe("allowedMonetizationTypes", () => {
  it("is subscription only unless rentals are enabled", () => {
    expect(allowedMonetizationTypes(false)).toEqual(["flatrate"]);
    expect(allowedMonetizationTypes(true)).toEqual(["flatrate", "rent", "buy"]);
  });
});

describe("evaluateEligibility", () => {
  it("accepts a subscription offer from a configured provider", () => {
    const result = evaluateEligibility({
      ...base,
      offers: [offer(8, "flatrate"), offer(29, "flatrate")],
    });
    expect(result.availability).toBe("ELIGIBLE");
    expect(result.matchingOffers).toEqual([offer(8, "flatrate")]);
  });

  it("does not treat a rental or purchase as a subscription", () => {
    expect(
      evaluateEligibility({ ...base, offers: [offer(8, "rent"), offer(8, "buy")] }).availability,
    ).toBe("NOT_AVAILABLE");
  });

  it("accepts rentals and purchases when the group allows them", () => {
    const allowed = { ...base, allowedTypes: allowedMonetizationTypes(true) };
    expect(evaluateEligibility({ ...allowed, offers: [offer(8, "rent")] }).availability).toBe(
      "ELIGIBLE",
    );
    expect(evaluateEligibility({ ...allowed, offers: [offer(8, "ads")] }).availability).toBe(
      "NOT_AVAILABLE",
    );
  });

  it("ignores providers the group did not configure", () => {
    expect(evaluateEligibility({ ...base, offers: [offer(29, "flatrate")] }).availability).toBe(
      "NOT_AVAILABLE",
    );
  });

  it("says not available when TMDB confirmed there are no offers", () => {
    expect(evaluateEligibility({ ...base, offers: [] }).availability).toBe("NOT_AVAILABLE");
  });

  it("never assumes availability when the check could not be done", () => {
    const result = evaluateEligibility({ ...base, offers: null });
    expect(result.availability).toBe("UNKNOWN");
    expect(result.matchingOffers).toEqual([]);
  });

  it("excludes watched movies and the current selection even if they stream", () => {
    const offers = [offer(8, "flatrate")];
    expect(evaluateEligibility({ ...base, offers, watched: true }).availability).toBe("WATCHED");
    expect(evaluateEligibility({ ...base, offers, active: true }).availability).toBe("ACTIVE");
    expect(evaluateEligibility({ ...base, offers: null, watched: true }).availability).toBe(
      "WATCHED",
    );
  });

  it("handles a group with no providers", () => {
    expect(
      evaluateEligibility({ ...base, providerIds: new Set(), offers: [offer(8, "flatrate")] })
        .availability,
    ).toBe("NOT_AVAILABLE");
  });
});

describe("mapLimit", () => {
  it("keeps the order and never runs more than the limit at once", async () => {
    let running = 0;
    let peak = 0;
    const results = await mapLimit([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5 * (8 - n)));
      running--;
      return n * 10;
    });
    expect(results).toEqual([10, 20, 30, 40, 50, 60, 70]);
    expect(peak).toBe(3);
  });

  it("handles an empty list", async () => {
    expect(await mapLimit([], 4, async () => 1)).toEqual([]);
  });
});
