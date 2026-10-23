import Link from "next/link";
import { releaseYear } from "@/lib/format";
import type { CatalogItem } from "@/services/catalog-service";
import type { ProviderDirectory } from "@/services/provider-service";
import { AvailabilityStatus } from "./availability-status";
import { MoviePoster } from "./movie-poster";
import { ProviderBadges } from "./provider-badges";

export function MovieCard({
  item,
  directory,
}: {
  item: CatalogItem;
  directory: ProviderDirectory;
}) {
  const year = releaseYear(item.releaseDate);
  return (
    <li className="flex flex-col gap-2">
      <Link
        href={`/movies/${item.tmdbId}`}
        className="focus-visible:ring-ring flex flex-col gap-2 rounded-xl focus-visible:ring-2 focus-visible:outline-none"
      >
        <MoviePoster path={item.posterPath} title={item.title} decorative />
        <div className="px-0.5">
          <h2 className="line-clamp-2 text-sm leading-snug font-medium">{item.title}</h2>
          {year ? <p className="text-muted-foreground text-xs">{year}</p> : null}
        </div>
      </Link>
      <div className="px-0.5">
        {item.availability === "ELIGIBLE" ? (
          <ProviderBadges offers={item.offers} directory={directory} />
        ) : (
          <AvailabilityStatus availability={item.availability} />
        )}
      </div>
    </li>
  );
}
