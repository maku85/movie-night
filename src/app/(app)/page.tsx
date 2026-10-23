import { Clapperboard } from "lucide-react";
import Link from "next/link";
import { ShareButton } from "@/components/forms/share-button";
import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { ExpandableText } from "@/components/movies/expandable-text";
import { MovieHero } from "@/components/movies/movie-hero";
import { ProviderBadges, providerName, purchaseLabel } from "@/components/movies/provider-badges";
import { ScreeningTicket } from "@/components/movies/screening-ticket";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { MemberAvatar } from "@/components/ui/member-avatar";
import { actorOf, requireMember } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { formatRuntime, proposersLabel, releaseYear } from "@/lib/format";
import { screeningShareText } from "@/lib/share";
import { getTmdbClient } from "@/lib/tmdb/server";
import { getHomeScreening } from "@/services/home-service";

export default async function HomePage() {
  const access = await requireMember();
  const home = await getHomeScreening(getDb(), getTmdbClient(), actorOf(access));
  const isAdmin = access.role === "ADMIN";
  return (
    <>
      <PageHeader title="Film della settimana" description="La prossima serata del gruppo." />
      {!home ? (
        <div className="max-w-3xl">
          <EmptyState
            icon={Clapperboard}
            title="Nessun film selezionato"
            description={
              isAdmin
                ? "Estrai un film dalla lista del gruppo o sceglilo tu."
                : "Il prossimo film comparirà qui quando un amministratore lo sceglierà. Intanto puoi proporre i tuoi."
            }
          >
            {isAdmin ? (
              <Link href="/admin/selections" className={buttonVariants({ size: "lg" })}>
                Estrai o scegli un film
              </Link>
            ) : (
              <Link href="/catalog" className={buttonVariants({ size: "lg" })}>
                Proponi un film
              </Link>
            )}
          </EmptyState>
        </div>
      ) : (
        <ScreeningMovie home={home} viewerProfileId={access.profile.id} isAdmin={isAdmin} />
      )}
    </>
  );
}

function ScreeningMovie({
  home,
  viewerProfileId,
  isAdmin,
}: {
  home: NonNullable<Awaited<ReturnType<typeof getHomeScreening>>>;
  viewerProfileId: string;
  isAdmin: boolean;
}) {
  const { screening } = home;
  const { movie } = screening;
  const meta = [releaseYear(movie.releaseDate), formatRuntime(movie.runtimeMinutes)]
    .filter(Boolean)
    .join(" · ");
  const proposedBy = proposersLabel(screening.proposers, viewerProfileId);

  return (
    <article>
      <MovieHero
        backdropPath={movie.backdropPath}
        posterPath={movie.posterPath}
        title={screening.title}
        decorativePoster
        narrow
      >
        <header>
          <h2 className="text-page-title">{screening.title}</h2>
          {meta ? <p className="text-muted-foreground text-sm tabular-nums">{meta}</p> : null}
        </header>
        <ScreeningTicket
          scheduledFor={screening.scheduledFor}
          postponed={screening.status === "POSTPONED"}
          chosenBy={
            screening.selectionSource === "ADMIN"
              ? `Scelto da ${screening.selectedByName ?? "un amministratore"}`
              : "Estratto a sorte"
          }
        />
        <section aria-labelledby="where" className="space-y-2">
          <h3 id="where" className="text-section">
            Dove guardarlo
          </h3>
          {home.offers.length > 0 ? (
            <ProviderBadges offers={home.offers} directory={home.directory} size="lg" />
          ) : (
            <p className="text-muted-foreground text-sm">
              {home.availabilityUnknown
                ? "Disponibilità streaming non verificabile al momento."
                : "Non disponibile sui servizi configurati al momento."}
            </p>
          )}
        </section>
        {proposedBy ? (
          <div className="flex items-center gap-2">
            <span className="flex -space-x-1.5">
              {screening.proposers.map((proposer) => (
                <MemberAvatar
                  key={proposer.profileId}
                  name={proposer.displayName}
                  size="sm"
                  className="ring-background ring-2"
                />
              ))}
            </span>
            <p className="text-muted-foreground text-sm">{proposedBy}</p>
          </div>
        ) : null}
        {movie.genres.length > 0 ? (
          <ul aria-label="Generi" className="flex flex-wrap gap-1.5">
            {movie.genres.map((genre) => (
              <li key={genre.id}>
                <Badge variant="secondary">{genre.name}</Badge>
              </li>
            ))}
          </ul>
        ) : null}
        <ExpandableText text={movie.overview || "Trama non disponibile in italiano."} />
        <div className="flex flex-wrap gap-3">
          <ShareButton
            text={screeningShareText({
              title: screening.title,
              scheduledFor: screening.scheduledFor,
              providerNames: [...new Set(home.offers.map((offer) => offer.providerId))].map(
                (id) => {
                  const label = purchaseLabel(home.offers, id);
                  return label
                    ? `${providerName(home.directory, id)} (${label.toLowerCase()})`
                    : providerName(home.directory, id);
                },
              ),
            })}
          />
          {isAdmin ? (
            <Link href="/admin/selections" className={buttonVariants({ size: "lg" })}>
              Gestisci proiezione
            </Link>
          ) : null}
        </div>
      </MovieHero>
    </article>
  );
}
