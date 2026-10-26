import { Star } from "lucide-react";
import { GroupLink } from "@/components/layout/group-context";
import { AvatarStack } from "@/components/ui/member-avatar";
import {
  formatRuntime,
  formatVote,
  joinNames,
  plotOf,
  proposersLabel,
  proposersSummary,
  releaseYear,
} from "@/lib/format";
import type { CatalogItem } from "@/services/catalog-service";
import type { ProviderDirectory } from "@/services/provider-service";
import { AvailabilityStatus } from "./availability-status";
import { ClampedPlot } from "./clamped-plot";
import { MoviePoster } from "./movie-poster";
import { ProviderBadges } from "./provider-badges";
import { WatchlistButton } from "./watchlist-button";

// The catalogue shows the same markup as a grid of posters or as a list of horizontal cards; the
// choice lives in `data-catalog-view` on an ancestor (see catalog-view.tsx), so it needs no
// second render and nothing flashes when it is restored. The `group-data-[catalog-view=list]/catalog`
// classes are written out in full because Tailwind only generates what it finds spelled out.

/**
 * Reading order, top to bottom: poster (the vote sits on it, the bookmark opposite), title, year
 * and runtime, the plot (list view only), where it can be watched, who proposed it. The whole card
 * is one link, stretched over it from the title; the bookmark sits above that link. In the grid
 * the title reserves two lines so the rows line up; the last two rows take space only when they
 * have content.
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
  const plot = plotOf(item.overview, item.fallbackOverview);
  const proposedByMe = item.proposers.some((p) => p.profileId === viewerProfileId);
  const proposedBy = proposersLabel(item.proposers, viewerProfileId, item.hiddenProposers);
  // Only eligible movies can be proposed; a proposal that is no longer eligible can still be removed.
  const showButton = item.availability === "ELIGIBLE" || proposedByMe;

  return (
    <li className="group-data-[catalog-view=list]/catalog:bg-card relative flex flex-col gap-2 group-data-[catalog-view=list]/catalog:flex-row group-data-[catalog-view=list]/catalog:gap-4 group-data-[catalog-view=list]/catalog:rounded-2xl group-data-[catalog-view=list]/catalog:border group-data-[catalog-view=list]/catalog:p-3">
      <div className="relative group-data-[catalog-view=list]/catalog:w-24 group-data-[catalog-view=list]/catalog:shrink-0 sm:group-data-[catalog-view=list]/catalog:w-32">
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
        {showButton ? (
          <WatchlistButton
            variant="icon"
            tmdbId={item.tmdbId}
            movieId={item.movieId}
            proposedByMe={proposedByMe}
            className="absolute top-1.5 right-1.5 z-10"
          />
        ) : null}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="px-0.5">
          <h2 className="line-clamp-2 min-h-[2.5rem] text-sm leading-tight font-medium group-data-[catalog-view=list]/catalog:min-h-0 group-data-[catalog-view=list]/catalog:text-base">
            <GroupLink
              href={`/movies/${item.tmdbId}`}
              prefetch={false}
              className="focus-visible:after:ring-ring outline-none after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:after:ring-2"
            >
              {item.title}
            </GroupLink>
          </h2>
          <p className="text-muted-foreground text-meta h-5 truncate tabular-nums">{meta}</p>
        </div>
        <div className="text-muted-foreground hidden space-y-1.5 px-0.5 group-data-[catalog-view=list]/catalog:block">
          {item.directors.length > 0 || item.cast.length > 0 ? (
            <dl className="space-y-0.5 text-sm">
              {item.directors.length > 0 ? (
                <div>
                  <dt className="sr-only">Regia</dt>
                  <dd>
                    <span aria-hidden>Regia: </span>
                    <span className="text-foreground">{joinNames(item.directors)}</span>
                  </dd>
                </div>
              ) : null}
              {item.cast.length > 0 ? (
                <div>
                  <dt className="sr-only">Cast principale</dt>
                  <dd>
                    <span aria-hidden>Con: </span>
                    <span className="text-foreground">{joinNames(item.cast)}</span>
                  </dd>
                </div>
              ) : null}
            </dl>
          ) : null}
          {plot ? (
            <ClampedPlot text={plot.text} english={plot.english} />
          ) : (
            <p className="text-sm">Trama non disponibile.</p>
          )}
        </div>
        <div className="flex items-start px-0.5 empty:hidden">
          {item.availability === "ELIGIBLE" ? (
            <ProviderBadges offers={item.offers} directory={directory} />
          ) : (
            <AvailabilityStatus availability={item.availability} />
          )}
        </div>
        {proposedBy ? (
          <div className="flex min-w-0 items-center gap-2 px-0.5">
            <AvatarStack names={item.proposers.map((p) => p.displayName)} looks={item.proposers} />
            <span className="sr-only">{proposedBy}</span>
            <span aria-hidden className="text-muted-foreground text-meta min-w-0 truncate">
              {proposersSummary(item.proposers, viewerProfileId, item.hiddenProposers)}
            </span>
          </div>
        ) : null}
      </div>
    </li>
  );
}
