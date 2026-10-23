import Link from "next/link";
import { AvatarStack } from "@/components/ui/member-avatar";
import { proposersSummary, releaseYear } from "@/lib/format";
import type { ProviderDirectory } from "@/services/provider-service";
import type { CandidateItem, WatchlistItem } from "@/services/watchlist-service";
import { AvailabilityStatus } from "./availability-status";
import { MoviePoster } from "./movie-poster";
import { ProviderBadges } from "./provider-badges";
import { WatchlistButton } from "./watchlist-button";
import { WeightDots } from "./weight-dots";

/** One proposed movie as a compact card: poster, state, who proposed it, the caller's own bookmark. */
export function WatchlistRow({
  item,
  directory,
  viewerProfileId,
  headingLevel = 2,
  memberCount,
  showProposers = true,
}: {
  item: WatchlistItem | CandidateItem;
  directory: ProviderDirectory;
  viewerProfileId: string;
  /** 3 when the row sits inside a section that has its own h2. */
  headingLevel?: 2 | 3;
  /** Members of the group: the length of the weight dots. */
  memberCount: number;
  /** False on the viewer's own list, where "proposed by you" is implied. */
  showProposers?: boolean;
}) {
  const Heading = headingLevel === 3 ? "h3" : "h2";
  const { movie } = item;
  const year = releaseYear(movie.releaseDate);
  const proposedByMe = item.proposers.some((p) => p.profileId === viewerProfileId);
  const proposedBy = proposersSummary(item.proposers, viewerProfileId);
  const weight = "weight" in item ? item.weight : null;

  return (
    <li className="bg-card flex gap-3 rounded-xl border p-3">
      <Link
        href={`/movies/${movie.tmdbId}`}
        prefetch={false}
        aria-hidden="true"
        tabIndex={-1}
        className="focus-visible:ring-ring w-16 shrink-0 self-start rounded-lg focus-visible:ring-2 focus-visible:outline-none"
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
          {year ? <p className="text-muted-foreground text-meta tabular-nums">{year}</p> : null}
        </div>
        {item.availability === "ELIGIBLE" ? (
          <ProviderBadges offers={item.offers} directory={directory} />
        ) : (
          <AvailabilityStatus availability={item.availability} />
        )}
        {showProposers && proposedBy ? (
          <div className="flex items-center gap-2">
            <AvatarStack names={item.proposers.map((p) => p.displayName)} />
            <p className="text-muted-foreground text-meta">{proposedBy}</p>
            {weight !== null ? <WeightDots weight={weight} total={memberCount} /> : null}
          </div>
        ) : null}
      </div>
      {item.availability === "ELIGIBLE" || proposedByMe ? (
        <WatchlistButton
          variant="icon"
          tmdbId={movie.tmdbId}
          movieId={movie.id}
          proposedByMe={proposedByMe}
          className="self-start"
        />
      ) : null}
    </li>
  );
}
