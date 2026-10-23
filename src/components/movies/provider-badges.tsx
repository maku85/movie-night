import Image from "next/image";
import { imageUrl } from "@/lib/tmdb/images";
import type { Offer } from "@/lib/tmdb/types";
import type { ProviderDirectory } from "@/services/provider-service";

export function providerName(directory: ProviderDirectory, providerId: number): string {
  return directory.get(providerId)?.name ?? `Servizio ${providerId}`;
}

/** Logos of the services that make a movie eligible; text when a logo is not available. */
export function ProviderBadges({
  offers,
  directory,
}: {
  offers: readonly Offer[];
  directory: ProviderDirectory;
}) {
  const ids = [...new Set(offers.map((offer) => offer.providerId))];
  if (ids.length === 0) {
    return null;
  }
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Disponibile su">
      {ids.map((id) => {
        const name = providerName(directory, id);
        const logo = imageUrl(directory.get(id)?.logoPath, "w92");
        return (
          <li key={id} title={name}>
            {logo ? (
              <>
                <Image
                  src={logo}
                  alt=""
                  width={28}
                  height={28}
                  unoptimized
                  className="size-7 rounded-md"
                />
                <span className="sr-only">{name}</span>
              </>
            ) : (
              <span className="bg-secondary text-secondary-foreground rounded-md px-2 py-1 text-xs">
                {name}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
