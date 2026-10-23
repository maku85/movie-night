import { TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackButton } from "@/components/layout/back-button";
import { EmptyState } from "@/components/layout/empty-state";
import { AvailabilityStatus } from "@/components/movies/availability-status";
import { ExpandableText } from "@/components/movies/expandable-text";
import { MovieHero } from "@/components/movies/movie-hero";
import { ProviderBadges, providerName } from "@/components/movies/provider-badges";
import { TmdbAttribution } from "@/components/movies/tmdb-attribution";
import { WatchlistButton } from "@/components/movies/watchlist-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { AvatarStack } from "@/components/ui/member-avatar";
import { requireMember } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { formatRuntime, proposersLabel, releaseYear } from "@/lib/format";
import { getTmdbClient } from "@/lib/tmdb/server";
import { type MonetizationType, TmdbError } from "@/lib/tmdb/types";
import { tmdbIdParam } from "@/lib/validation/catalog";
import { getMovieDetail } from "@/services/catalog-service";
import { loadProviderDirectory } from "@/services/provider-service";

export const metadata: Metadata = { title: "Film" };

const OFFER_LABELS: Record<MonetizationType, string> = {
  flatrate: "Streaming",
  rent: "Noleggio",
  buy: "Acquisto",
  ads: "Gratis con pubblicità",
  free: "Gratis",
};

export default async function MoviePage({ params }: PageProps<"/movies/[tmdbId]">) {
  const access = await requireMember();
  const parsed = tmdbIdParam.safeParse((await params).tmdbId);
  if (!parsed.success) {
    notFound();
  }

  const client = getTmdbClient();
  let detail: Awaited<ReturnType<typeof getMovieDetail>>;
  try {
    detail = await getMovieDetail(getDb(), client, {
      groupId: access.groupId,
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

  const { movie, availability, offers, allOffers, proposers } = detail;
  const proposedByMe = proposers.some((p) => p.profileId === access.profile.id);
  const proposedBy = proposersLabel(proposers, access.profile.id);
  const directory = await loadProviderDirectory(client, detail.region, detail.groupProviders);
  const year = releaseYear(movie.releaseDate);
  const runtime = formatRuntime(movie.runtimeMinutes);
  const offersByType = (allOffers ?? []).reduce<Map<MonetizationType, string[]>>(
    (groups, offer) => {
      const names = groups.get(offer.monetizationType) ?? [];
      names.push(providerName(directory, offer.providerId));
      groups.set(offer.monetizationType, names);
      return groups;
    },
    new Map(),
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

              {offersByType.size > 0 ? (
                <dl className="space-y-3 border-t pt-4">
                  {[...offersByType.entries()].map(([type, names]) => (
                    <div key={type} className="space-y-1.5">
                      <dt className="text-muted-foreground text-meta font-medium">
                        {OFFER_LABELS[type]}
                      </dt>
                      <dd>
                        <ul className="flex flex-wrap gap-1.5">
                          {[...new Set(names)].map((name) => (
                            <li
                              key={name}
                              className="bg-secondary text-secondary-foreground rounded-full px-3 py-1 text-sm"
                            >
                              {name}
                            </li>
                          ))}
                        </ul>
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : allOffers?.length === 0 ? (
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
            <AvatarStack names={proposers.map((p) => p.displayName)} max={5} />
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

        <ExpandableText text={movie.overview || "Trama non disponibile in italiano."} />
      </MovieHero>

      <TmdbAttribution className="mt-10" />
    </article>
  );
}
