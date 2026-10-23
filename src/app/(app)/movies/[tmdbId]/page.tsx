import { TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/layout/empty-state";
import { AvailabilityStatus } from "@/components/movies/availability-status";
import { MoviePoster } from "@/components/movies/movie-poster";
import { ProviderBadges, providerName } from "@/components/movies/provider-badges";
import { TmdbAttribution } from "@/components/movies/tmdb-attribution";
import { WatchlistButton } from "@/components/movies/watchlist-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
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
      <Link
        href="/catalog"
        className="text-muted-foreground mb-4 inline-block text-sm underline-offset-4 hover:underline"
      >
        ← Torna al catalogo
      </Link>

      <div className="grid gap-6 sm:grid-cols-[minmax(0,14rem)_1fr]">
        <MoviePoster
          path={movie.posterPath}
          title={movie.title}
          size="w500"
          priority
          className="max-w-56"
        />

        <div className="space-y-4">
          <header>
            <h1 className="text-2xl font-semibold tracking-tight">{movie.title}</h1>
            {movie.originalTitle !== movie.title ? (
              <p className="text-muted-foreground text-sm">{movie.originalTitle}</p>
            ) : null}
            <p className="text-muted-foreground mt-1 text-sm">
              {[year, runtime].filter(Boolean).join(" · ")}
            </p>
          </header>

          {movie.genres.length > 0 ? (
            <ul className="flex flex-wrap gap-1.5" aria-label="Generi">
              {movie.genres.map((genre) => (
                <li key={genre.id}>
                  <Badge variant="secondary">{genre.name}</Badge>
                </li>
              ))}
            </ul>
          ) : null}

          <p className="text-sm leading-relaxed">
            {movie.overview || "Trama non disponibile in italiano."}
          </p>

          {proposedBy ? <p className="text-muted-foreground text-sm">{proposedBy}</p> : null}
          {availability === "ELIGIBLE" || proposedByMe ? (
            <WatchlistButton
              tmdbId={movie.tmdbId}
              movieId={movie.id}
              proposedByMe={proposedByMe}
              size="default"
            />
          ) : null}

          <Card>
            <CardContent className="space-y-3 pt-6">
              <h2 className="text-sm font-medium">Dove guardarlo</h2>
              {availability === "ELIGIBLE" ? (
                <>
                  <p className="text-sm">Disponibile sui servizi del gruppo:</p>
                  <ProviderBadges offers={offers} directory={directory} />
                </>
              ) : (
                <AvailabilityStatus availability={availability} />
              )}

              {offersByType.size > 0 ? (
                <dl className="text-muted-foreground space-y-1 border-t pt-3 text-xs">
                  {[...offersByType.entries()].map(([type, names]) => (
                    <div key={type} className="flex gap-2">
                      <dt className="shrink-0 font-medium">{OFFER_LABELS[type]}:</dt>
                      <dd>{[...new Set(names)].join(", ")}</dd>
                    </div>
                  ))}
                </dl>
              ) : allOffers?.length === 0 ? (
                <p className="text-muted-foreground border-t pt-3 text-xs">
                  Non risulta disponibile in nessun servizio in Italia.
                </p>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>

      <TmdbAttribution className="mt-10" />
    </article>
  );
}
