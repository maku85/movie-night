import { ChevronDown } from "lucide-react";
import type { MonetizationType, Offer } from "@/lib/tmdb/types";
import type { ProviderDirectory } from "@/services/provider-service";
import { providerName } from "./provider-badges";

/**
 * Names of the services outside the group's own that offer the movie in a way the group accepts,
 * one entry per name (TMDB lists the same service under several ids). Rentals and purchases are
 * left out unless the group allows them.
 */
export function otherServiceNames(
  allOffers: readonly Offer[],
  groupProviderIds: readonly number[],
  allowedTypes: readonly MonetizationType[],
  directory: ProviderDirectory,
): string[] {
  const names = allOffers
    .filter(
      (offer) =>
        !groupProviderIds.includes(offer.providerId) &&
        allowedTypes.includes(offer.monetizationType),
    )
    .map((offer) => providerName(directory, offer.providerId));
  return [...new Set(names)].sort((a, b) => a.localeCompare(b, "it"));
}

/** The rest of what TMDB lists, as plain text: not a control, so no pill shape. */
export function OtherServices({ names }: { names: readonly string[] }) {
  if (names.length === 0) {
    return null;
  }
  return (
    <details className="group border-t pt-4">
      <summary className="focus-visible:ring-ring flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg text-sm font-medium focus-visible:ring-2 focus-visible:outline-none [&::-webkit-details-marker]:hidden">
        Altri servizi ({names.length})
        <ChevronDown
          aria-hidden
          className="text-muted-foreground size-5 shrink-0 transition-transform duration-200 group-open:rotate-180"
        />
      </summary>
      <p className="text-muted-foreground mt-2 text-sm">{names.join(", ")}</p>
    </details>
  );
}
