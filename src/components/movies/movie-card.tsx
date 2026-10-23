import Link from "next/link";
import { AvatarStack } from "@/components/ui/member-avatar";
import { proposersLabel, releaseYear } from "@/lib/format";
import type { CatalogItem } from "@/services/catalog-service";
import type { ProviderDirectory } from "@/services/provider-service";
import { AvailabilityStatus } from "./availability-status";
import { MoviePoster } from "./movie-poster";
import { ProviderBadges } from "./provider-badges";
import { WatchlistButton } from "./watchlist-button";

/** Every card has the same height: a two-line title and a row each for services and proposers. */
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
    <li className="relative flex flex-col gap-2">
      <Link
        href={`/movies/${item.tmdbId}`}
        prefetch={false}
        className="focus-visible:ring-ring flex flex-col gap-2 rounded-xl focus-visible:ring-2 focus-visible:outline-none"
      >
        <MoviePoster
          path={item.posterPath}
          title={item.title}
          decorative
          transitionName={`poster-${item.tmdbId}`}
        />
        <div className="px-0.5">
          <h2 className="line-clamp-2 min-h-[2.5rem] text-sm leading-tight font-medium">
            {item.title}
          </h2>
          <p className="text-muted-foreground text-meta h-5 tabular-nums">{year}</p>
        </div>
      </Link>
      {showButton ? (
        <WatchlistButton
          variant="icon"
          tmdbId={item.tmdbId}
          movieId={item.movieId}
          proposedByMe={proposedByMe}
          className="absolute top-1.5 right-1.5"
        />
      ) : null}
      <div className="flex min-h-10 items-start px-0.5">
        {item.availability === "ELIGIBLE" ? (
          <ProviderBadges offers={item.offers} directory={directory} />
        ) : (
          <AvailabilityStatus availability={item.availability} />
        )}
      </div>
      <div className="flex min-h-6 items-center px-0.5">
        <AvatarStack names={item.proposers.map((p) => p.displayName)} />
        {proposedBy ? <span className="sr-only">{proposedBy}</span> : null}
      </div>
    </li>
  );
}
