import { TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackButton } from "@/components/layout/back-button";
import { EmptyState } from "@/components/layout/empty-state";
import { AvailabilityStatus } from "@/components/movies/availability-status";
import { MovieFacts } from "@/components/movies/movie-facts";
import { MovieHero } from "@/components/movies/movie-hero";
import { OtherServices, otherServiceNames } from "@/components/movies/other-services";
import { Plot } from "@/components/movies/plot";
import { ProviderBadges } from "@/components/movies/provider-badges";
import { WatchlistButton } from "@/components/movies/watchlist-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { AvatarStack } from "@/components/ui/member-avatar";
import { requireGroupMember } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { formatRuntime, proposersLabel, releaseYear } from "@/lib/format";
import { getTmdbClient } from "@/lib/tmdb/server";
import { TmdbError } from "@/lib/tmdb/types";
import { tmdbIdParam } from "@/lib/validation/catalog";
import { getMovieDetail } from "@/services/catalog-service";
import { loadProviderDirectory } from "@/services/provider-service";

export const metadata: Metadata = { title: "Film" };

export default async function MoviePage({ params }: PageProps<"/g/[slug]/movies/[tmdbId]">) {
  const { slug } = await params;
  const access = await requireGroupMember(slug);
  const parsed = tmdbIdParam.safeParse((await params).tmdbId);
  if (!parsed.success) {
    notFound();
  }

  const client = getTmdbClient();
  let detail: Awaited<ReturnType<typeof getMovieDetail>>;
  try {
    detail = await getMovieDetail(getDb(), client, {
      groupId: access.groupId,
      viewerProfileId: access.profile.id,
      tmdbId: parsed.data,
    });
  } catch (error) {
    if (error instanceof TmdbError) {
      if (error.kind === "not_found") {
        notFound();
      }
      console.error("TMDB request failed:", error.kind);
      return (
        <EmptyState
          icon={TriangleAlert}
          title="Film non raggiungibile"
          description="Non riusciamo a contattare TMDB in questo momento. Riprova tra poco."
        />
      );
    }
    throw error;
  }

  const { movie, availability, offers, allOffers, proposers, hiddenProposers } = detail;
  const proposedByMe = proposers.some((p) => p.profileId === access.profile.id);
  const proposedBy = proposersLabel(proposers, access.profile.id, hiddenProposers);
  const directory = await loadProviderDirectory(client, detail.region, detail.groupProviders);
  const year = releaseYear(movie.releaseDate);
  const runtime = formatRuntime(movie.runtimeMinutes);
  const others = otherServiceNames(
    allOffers ?? [],
    detail.groupProviders.map((provider) => provider.id),
    detail.allowedTypes,
    directory,
  );

  return (
    <article>
      <BackButton fallbackHref="/catalog" />

      <MovieHero
        backdropPath={movie.backdropPath}
        posterPath={movie.posterPath}
        title={movie.title}
        posterTransitionName={`poster-${movie.tmdbId}`}
        aside={
          <Card>
            <CardContent className="space-y-4 pt-6">
              <h2 className="text-section">Dove guardarlo</h2>
              {availability === "ELIGIBLE" ? (
                <div className="space-y-2">
                  <p className="text-sm">Disponibile sui servizi del gruppo:</p>
                  <ProviderBadges offers={offers} directory={directory} size="lg" />
                </div>
              ) : (
                <AvailabilityStatus availability={availability} />
              )}

              <OtherServices names={others} />
              {allOffers?.length === 0 ? (
                <p className="text-muted-foreground border-t pt-4 text-sm">
                  Non risulta disponibile in nessun servizio in Italia.
                </p>
              ) : null}
            </CardContent>
          </Card>
        }
      >
        <header>
          <h1 className="text-page-title">{movie.title}</h1>
          {movie.originalTitle !== movie.title ? (
            <p className="text-muted-foreground text-sm">{movie.originalTitle}</p>
          ) : null}
          <p className="text-muted-foreground mt-1 text-sm tabular-nums">
            {[year, runtime].filter(Boolean).join(" · ")}
          </p>
          {movie.extras?.tagline ? (
            <p className="mt-2 text-sm italic">{movie.extras.tagline}</p>
          ) : null}
        </header>

        {availability === "ELIGIBLE" || proposedByMe ? (
          <WatchlistButton
            tmdbId={movie.tmdbId}
            movieId={movie.id}
            proposedByMe={proposedByMe}
            className="sm:w-auto"
          />
        ) : null}

        {proposedBy ? (
          <div className="flex items-center gap-2">
            <AvatarStack names={proposers.map((p) => p.displayName)} looks={proposers} max={5} />
            <p className="text-muted-foreground text-sm">{proposedBy}</p>
          </div>
        ) : null}

        {movie.genres.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5" aria-label="Generi">
            {movie.genres.map((genre) => (
              <li key={genre.id}>
                <Badge variant="secondary">{genre.name}</Badge>
              </li>
            ))}
          </ul>
        ) : null}

        <Plot overview={movie.overview} fallback={movie.extras?.fallbackOverview} />

        <MovieFacts extras={movie.extras} title={movie.title} />
      </MovieHero>
    </article>
  );
}
