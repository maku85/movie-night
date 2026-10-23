import { Star } from "lucide-react";
import Link from "next/link";
import { AvatarStack } from "@/components/ui/member-avatar";
import {
  formatRuntime,
  formatVote,
  proposersLabel,
  proposersSummary,
  releaseYear,
} from "@/lib/format";
import type { CatalogItem } from "@/services/catalog-service";
import type { ProviderDirectory } from "@/services/provider-service";
import { AvailabilityStatus } from "./availability-status";
import { MoviePoster } from "./movie-poster";
import { ProviderBadges } from "./provider-badges";
import { WatchlistButton } from "./watchlist-button";

/**
 * Reading order, top to bottom: poster (the vote sits on it, the bookmark opposite), title, year
 * and runtime, where it can be watched, who proposed it. The title reserves two lines so the rows
 * line up across a grid row; the last two rows take space only when they have content.
 */
export function MovieCard({
  item,
  directory,
  viewerProfileId,
}: {
  item: CatalogItem;
  directory: ProviderDirectory;
  viewerProfileId: string;
}) {
  const meta = [releaseYear(item.releaseDate), formatRuntime(item.runtimeMinutes)]
    .filter(Boolean)
    .join(" · ");
  const vote = formatVote(item.voteAverage);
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
        <div className="relative">
          <MoviePoster
            path={item.posterPath}
            title={item.title}
            decorative
            transitionName={`poster-${item.tmdbId}`}
          />
          {vote ? (
            <span className="text-meta absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-0.5 font-semibold text-white tabular-nums">
              <Star aria-hidden className="size-3 fill-amber-400 text-amber-400" />
              <span className="sr-only">Voto TMDB </span>
              {vote}
            </span>
          ) : null}
        </div>
        <div className="px-0.5">
          <h2 className="line-clamp-2 min-h-[2.5rem] text-sm leading-tight font-medium">
            {item.title}
          </h2>
          <p className="text-muted-foreground text-meta h-5 truncate tabular-nums">{meta}</p>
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
      <div className="flex items-start px-0.5 empty:hidden">
        {item.availability === "ELIGIBLE" ? (
          <ProviderBadges offers={item.offers} directory={directory} />
        ) : (
          <AvailabilityStatus availability={item.availability} />
        )}
      </div>
      {item.proposers.length > 0 ? (
        <div className="flex min-w-0 items-center gap-2 px-0.5">
          <AvatarStack names={item.proposers.map((p) => p.displayName)} />
          {proposedBy ? <span className="sr-only">{proposedBy}</span> : null}
          <span aria-hidden className="text-muted-foreground text-meta min-w-0 truncate">
            {proposersSummary(item.proposers, viewerProfileId)}
          </span>
        </div>
      ) : null}
    </li>
  );
}
