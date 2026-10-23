import Image from "next/image";
import { imageUrl } from "@/lib/tmdb/images";
import type { Offer } from "@/lib/tmdb/types";
import { cn } from "@/lib/utils";
import type { ProviderDirectory } from "@/services/provider-service";

export function providerName(directory: ProviderDirectory, providerId: number): string {
  return directory.get(providerId)?.name ?? `Servizio ${providerId}`;
}

/**
 * How a service offers the movie when it is not included in a subscription: "Noleggio", "Acquisto"
 * or both. Null when the service also streams it (subscription, with ads or free), because then
 * nothing extra is needed to watch it.
 */
export function purchaseLabel(offers: readonly Offer[], providerId: number): string | null {
  const types = new Set(
    offers.filter((offer) => offer.providerId === providerId).map((o) => o.monetizationType),
  );
  if (types.has("flatrate") || types.has("ads") || types.has("free")) {
    return null;
  }
  if (types.has("rent") && types.has("buy")) {
    return "Noleggio o acquisto";
  }
  if (types.has("rent")) {
    return "Noleggio";
  }
  return types.has("buy") ? "Acquisto" : null;
}

/** Logos of the services that make a movie eligible; text when a logo is not available. */
export function ProviderBadges({
  offers,
  directory,
  size = "md",
}: {
  offers: readonly Offer[];
  directory: ProviderDirectory;
  /** `lg` (40 px) for the logos that answer "where can I watch it". */
  size?: "md" | "lg";
}) {
  const px = size === "lg" ? 40 : 28;
  const ids = [...new Set(offers.map((offer) => offer.providerId))];
  if (ids.length === 0) {
    return null;
  }
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Disponibile su">
      {ids.map((id) => {
        const name = providerName(directory, id);
        const logo = imageUrl(directory.get(id)?.logoPath, "w92");
        const label = purchaseLabel(offers, id);
        return (
          <li key={id} title={name} className="inline-flex items-center gap-1.5">
            {logo ? (
              <>
                <Image
                  src={logo}
                  alt=""
                  width={px}
                  height={px}
                  unoptimized
                  className={size === "lg" ? "size-10 rounded-lg" : "size-7 rounded-md"}
                />
                <span className="sr-only">{name}</span>
              </>
            ) : (
              <span
                className={cn(
                  "bg-secondary text-secondary-foreground inline-flex items-center rounded-md px-2 text-xs",
                  size === "lg" ? "h-10" : "h-7",
                )}
              >
                {name}
              </span>
            )}
            {label ? <span className="text-muted-foreground text-meta">{label}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}
