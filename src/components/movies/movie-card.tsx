import Link from "next/link";
import { proposersLabel, releaseYear } from "@/lib/format";
import type { CatalogItem } from "@/services/catalog-service";
import type { ProviderDirectory } from "@/services/provider-service";
import { AvailabilityStatus } from "./availability-status";
import { MoviePoster } from "./movie-poster";
import { ProviderBadges } from "./provider-badges";
import { WatchlistButton } from "./watchlist-button";

export function MovieCard({
  item,
  directory,
  viewerProfileId,
}: {
  item: CatalogItem;
  directory: ProviderDirectory;
  viewerProfileId: string;
}) {
  const year = releaseYear(item.releaseDate);
  const proposedByMe = item.proposers.some((p) => p.profileId === viewerProfileId);
  const proposedBy = proposersLabel(item.proposers, viewerProfileId);
  // Only eligible movies can be proposed; a proposal that is no longer eligible can still be removed.
  const showButton = item.availability === "ELIGIBLE" || proposedByMe;

  return (
    <li className="flex flex-col gap-2">
      <Link
        href={`/movies/${item.tmdbId}`}
        prefetch={false}
        className="focus-visible:ring-ring flex flex-col gap-2 rounded-xl focus-visible:ring-2 focus-visible:outline-none"
      >
        <MoviePoster path={item.posterPath} title={item.title} decorative />
        <div className="px-0.5">
          <h2 className="line-clamp-2 text-sm leading-snug font-medium">{item.title}</h2>
          {year ? <p className="text-muted-foreground text-xs">{year}</p> : null}
        </div>
      </Link>
      <div className="space-y-2 px-0.5">
        {item.availability === "ELIGIBLE" ? (
          <ProviderBadges offers={item.offers} directory={directory} />
        ) : (
          <AvailabilityStatus availability={item.availability} />
        )}
        {proposedBy ? <p className="text-muted-foreground text-xs">{proposedBy}</p> : null}
        {showButton ? (
          <WatchlistButton
            tmdbId={item.tmdbId}
            movieId={item.movieId}
            proposedByMe={proposedByMe}
          />
        ) : null}
      </div>
    </li>
  );
}
