import Link from "next/link";
import { proposersLabel, releaseYear } from "@/lib/format";
import type { ProviderDirectory } from "@/services/provider-service";
import type { CandidateItem, WatchlistItem } from "@/services/watchlist-service";
import { AvailabilityStatus } from "./availability-status";
import { MoviePoster } from "./movie-poster";
import { ProviderBadges } from "./provider-badges";
import { WatchlistButton } from "./watchlist-button";

/** One proposed movie: poster, state, who proposed it, and the caller's own add/remove action. */
export function WatchlistRow({
  item,
  directory,
  viewerProfileId,
  headingLevel = 2,
}: {
  item: WatchlistItem | CandidateItem;
  directory: ProviderDirectory;
  viewerProfileId: string;
  /** 3 when the row sits inside a section that has its own h2. */
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 3 ? "h3" : "h2";
  const { movie } = item;
  const year = releaseYear(movie.releaseDate);
  const proposedByMe = item.proposers.some((p) => p.profileId === viewerProfileId);
  const proposedBy = proposersLabel(item.proposers, viewerProfileId);
  const weight = "weight" in item ? item.weight : null;

  return (
    <li className="border-border flex gap-3 border-b pb-4 last:border-b-0">
      <Link
        href={`/movies/${movie.tmdbId}`}
        prefetch={false}
        aria-hidden="true"
        tabIndex={-1}
        className="focus-visible:ring-ring w-16 shrink-0 rounded-lg focus-visible:ring-2 focus-visible:outline-none"
      >
        <MoviePoster path={movie.posterPath} title={movie.title} size="w154" decorative />
      </Link>
      <div className="min-w-0 flex-1 space-y-2">
        <div>
          <Heading className="text-sm leading-snug font-medium">
            <Link
              href={`/movies/${movie.tmdbId}`}
              prefetch={false}
              className="underline-offset-4 hover:underline"
            >
              {movie.title}
            </Link>
          </Heading>
          {year ? <p className="text-muted-foreground text-xs">{year}</p> : null}
        </div>
        {item.availability === "ELIGIBLE" ? (
          <ProviderBadges offers={item.offers} directory={directory} />
        ) : (
          <AvailabilityStatus availability={item.availability} />
        )}
        {proposedBy ? (
          <p className="text-muted-foreground text-xs">
            {proposedBy}
            {weight !== null ? ` · peso ${weight}` : null}
          </p>
        ) : null}
        {item.availability === "ELIGIBLE" || proposedByMe ? (
          <WatchlistButton tmdbId={movie.tmdbId} movieId={movie.id} proposedByMe={proposedByMe} />
        ) : null}
      </div>
    </li>
  );
}
