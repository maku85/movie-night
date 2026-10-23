import { CalendarClock, Clapperboard, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { MoviePoster } from "@/components/movies/movie-poster";
import { ProviderBadges } from "@/components/movies/provider-badges";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { actorOf, requireMember } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { formatRuntime, proposersLabel, releaseYear, screeningDateLabel } from "@/lib/format";
import { getTmdbClient } from "@/lib/tmdb/server";
import { getHomeScreening } from "@/services/home-service";

export default async function HomePage() {
  const access = await requireMember();
  const home = await getHomeScreening(getDb(), getTmdbClient(), actorOf(access));
  return (
    <>
      <PageHeader
        title="Film della settimana"
        description="La prossima serata del gruppo."
        action={
          access.role === "ADMIN" ? (
            <Link
              href="/admin"
              aria-label="Amministrazione"
              className={buttonVariants({ variant: "outline", size: "icon" })}
            >
              <ShieldCheck aria-hidden />
            </Link>
          ) : null
        }
      />
      {!home ? (
        <div className="space-y-5">
          <EmptyState
            icon={Clapperboard}
            title="Nessun film selezionato"
            description="Il prossimo film comparirà qui quando un amministratore lo sceglierà."
          />
          {access.role === "ADMIN" && (
            <Link href="/admin/selections" className={buttonVariants({ size: "lg" })}>
              Estrai o scegli un film
            </Link>
          )}
        </div>
      ) : (
        <article className="grid gap-6 sm:grid-cols-[minmax(0,14rem)_1fr]">
          <MoviePoster
            path={home.screening.movie.posterPath}
            title={home.screening.title}
            size="w500"
            priority
            decorative
            className="max-w-56"
          />
          <div className="space-y-4">
            <div>
              <h2 className="text-2xl font-semibold">{home.screening.title}</h2>
              <p className="text-muted-foreground text-sm">
                {[
                  releaseYear(home.screening.movie.releaseDate),
                  formatRuntime(home.screening.movie.runtimeMinutes),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <p className="font-medium tabular-nums">
              {screeningDateLabel(home.screening.scheduledFor)}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              {home.screening.status === "POSTPONED" ? (
                <StatusBadge tone="warning" icon={CalendarClock}>
                  Proiezione posticipata
                </StatusBadge>
              ) : (
                <StatusBadge tone="info" icon={Clapperboard}>
                  Film selezionato
                </StatusBadge>
              )}
              <span className="text-muted-foreground text-meta">
                {home.screening.selectionSource === "ADMIN"
                  ? `Scelto da ${home.screening.selectedByName ?? "un amministratore"}`
                  : "Estratto a sorte"}
              </span>
            </div>
            {home.screening.movie.genres.length > 0 && (
              <ul aria-label="Generi" className="flex flex-wrap gap-1.5">
                {home.screening.movie.genres.map((genre) => (
                  <li key={genre.id}>
                    <Badge variant="secondary">{genre.name}</Badge>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-sm leading-relaxed">
              {home.screening.movie.overview || "Trama non disponibile in italiano."}
            </p>
            {home.offers.length > 0 ? (
              <ProviderBadges offers={home.offers} directory={home.directory} />
            ) : (
              <p className="text-muted-foreground text-sm">
                {home.availabilityUnknown
                  ? "Disponibilità streaming non verificabile al momento."
                  : "Non disponibile sui servizi configurati al momento."}
              </p>
            )}
            {proposersLabel(home.screening.proposers, access.profile.id) && (
              <p className="text-muted-foreground text-sm">
                {proposersLabel(home.screening.proposers, access.profile.id)}
              </p>
            )}
            {access.role === "ADMIN" && (
              <Link href="/admin/selections" className={buttonVariants({ variant: "outline" })}>
                Gestisci proiezione
              </Link>
            )}
          </div>
        </article>
      )}
    </>
  );
}
