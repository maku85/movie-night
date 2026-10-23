import Image from "next/image";
import { imageUrl } from "@/lib/tmdb/images";
import type { Offer } from "@/lib/tmdb/types";
import { cn } from "@/lib/utils";
import type { ProviderDirectory } from "@/services/provider-service";

export function providerName(directory: ProviderDirectory, providerId: number): string {
  return directory.get(providerId)?.name ?? `Servizio ${providerId}`;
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
        return (
          <li key={id} title={name}>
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
          </li>
        );
      })}
    </ul>
  );
}
