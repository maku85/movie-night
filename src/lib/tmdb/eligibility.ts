import type { MonetizationType, Offer } from "./types";

export type Availability = "ELIGIBLE" | "NOT_AVAILABLE" | "UNKNOWN" | "WATCHED" | "ACTIVE";

/** Subscription only by default; rentals and purchases count only when the group allows them. */
export function allowedMonetizationTypes(includeRentals: boolean): MonetizationType[] {
  return includeRentals ? ["flatrate", "rent", "buy"] : ["flatrate"];
}

type EligibilityInput = {
  /** Null when availability could not be checked reliably. */
  offers: readonly Offer[] | null;
  providerIds: ReadonlySet<number>;
  allowedTypes: readonly MonetizationType[];
  watched: boolean;
  active: boolean;
};

/**
 * SPEC §7.1. A movie that was already watched or is the current selection is out regardless of
 * streaming; an availability check that failed never counts as available.
 */
export function evaluateEligibility(input: EligibilityInput): {
  availability: Availability;
  matchingOffers: Offer[];
} {
  if (input.watched) {
    return { availability: "WATCHED", matchingOffers: [] };
  }
  if (input.active) {
    return { availability: "ACTIVE", matchingOffers: [] };
  }
  if (input.offers === null) {
    return { availability: "UNKNOWN", matchingOffers: [] };
  }
  const matchingOffers = input.offers.filter(
    (offer) =>
      input.providerIds.has(offer.providerId) &&
      input.allowedTypes.includes(offer.monetizationType),
  );
  return {
    availability: matchingOffers.length > 0 ? "ELIGIBLE" : "NOT_AVAILABLE",
    matchingOffers,
  };
}
