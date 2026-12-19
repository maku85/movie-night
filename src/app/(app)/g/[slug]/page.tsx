import { Clapperboard } from "lucide-react";
import { ShareButton, WhatsAppLink } from "@/components/forms/share-button";
import { EmptyState } from "@/components/layout/empty-state";
import { GroupLink } from "@/components/layout/group-context";
import { InstallBanner } from "@/components/layout/install-app";
import { PageHeader } from "@/components/layout/page-header";
import { AttendancePanel } from "@/components/movies/attendance-panel";
import { MemberBanner } from "@/components/movies/member-banner";
import { GroupShortcuts } from "@/components/movies/members-link";
import { MovieHero } from "@/components/movies/movie-hero";
import { Plot } from "@/components/movies/plot";
import { ProviderBadges, providerName, purchaseLabel } from "@/components/movies/provider-badges";
import { RatingForm } from "@/components/movies/rating-form";
import { ScreeningDateBanner } from "@/components/movies/screening-date-banner";
import { ScreeningTicket } from "@/components/movies/screening-ticket";
import { ThemeBanner, ThemeTag } from "@/components/movies/theme-banner";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { MemberAvatar } from "@/components/ui/member-avatar";
import { actorOf, requireGroupMember } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { formatRuntime, proposersLabel, releaseYear } from "@/lib/format";
import { groupApiPath, groupPath } from "@/lib/group-path";
import { mainProviderId, screeningShareText } from "@/lib/share";
import { getTmdbClient } from "@/lib/tmdb/server";
import {
  getAttendance,
  getEveningAttendance,
  type ScreeningAttendance,
} from "@/services/attendance-service";
import { getFeatureStates } from "@/services/feature-service";
import { getHomeScreening } from "@/services/home-service";
import { getNextMember } from "@/services/member-draw-service";
import { listMemberDirectory } from "@/services/membership-service";
import { getVotePrompt } from "@/services/ratings-service";
import { getAnnouncedScreeningDate } from "@/services/screening-date-service";
import { getNextTheme } from "@/services/theme-service";

export default async function HomePage({ params }: PageProps<"/g/[slug]">) {
  const { slug } = await params;
  const access = await requireGroupMember(slug);
  const db = getDb();
  const actor = actorOf(access);
  const home = await getHomeScreening(db, getTmdbClient(), actor);
  const features = await getFeatureStates(db, actor);
  const attendance =
    home && features.ATTENDANCE.enabled
      ? ((await getAttendance(db, actor, [home.screening.id])).get(home.screening.id) ?? null)
      : null;
  const isAdmin = access.role === "ADMIN";
  const theme = home ? null : await getNextTheme(db, actor);
  const nextMember = home ? null : await getNextMember(db, actor);
  const announcedDate = home ? null : await getAnnouncedScreeningDate(db, actor);
  // Answers can come as soon as the date is known, before the movie is picked.
  const eveningAttendance =
    announcedDate && features.ATTENDANCE.enabled ? await getEveningAttendance(db, actor) : null;
  const members = await listMemberDirectory(db, actor);
  const votePrompt =
    !home && features.RATINGS.enabled && features.ATTENDANCE.enabled
      ? await getVotePrompt(db, actor)
      : null;
  return (
    <>
      <PageHeader title="Film della settimana" description="La prossima serata del gruppo." />
      <InstallBanner />
      {!home ? (
        <div className="max-w-3xl">
          {votePrompt ? (
            <Card className="mb-5 p-5">
              <h2 className="text-section mb-3">
                Com’era <em>{votePrompt.title}</em>?
              </h2>
              <RatingForm screeningId={votePrompt.screeningId} initial={null} />
            </Card>
          ) : null}
          {announcedDate ? (
            <ScreeningDateBanner date={announcedDate} timeZone={access.timeZone} />
          ) : null}
          {eveningAttendance ? (
            <Card className="mb-5 p-5">
              <AttendancePanel attendance={eveningAttendance} headingLevel={2} />
            </Card>
          ) : null}
          {nextMember ? (
            <MemberBanner announced={nextMember} viewerProfileId={access.profile.id} />
          ) : null}
          {theme ? <ThemeBanner theme={theme} catalogShortcuts /> : null}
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
              <GroupLink href="/admin/selections" className={buttonVariants({ size: "lg" })}>
                Estrai o scegli un film
              </GroupLink>
            ) : (
              <GroupLink href="/catalog" className={buttonVariants({ size: "lg" })}>
                Proponi un film
              </GroupLink>
            )}
          </EmptyState>
        </div>
      ) : (
        <ScreeningMovie
          slug={slug}
          home={home}
          attendance={attendance}
          viewerProfileId={access.profile.id}
          timeZone={access.timeZone}
          isAdmin={isAdmin}
        />
      )}
      <GroupShortcuts members={members} />
    </>
  );
}

function ScreeningMovie({
  slug,
  home,
  attendance,
  viewerProfileId,
  timeZone,
  isAdmin,
}: {
  slug: string;
  home: NonNullable<Awaited<ReturnType<typeof getHomeScreening>>>;
  attendance: ScreeningAttendance | null;
  viewerProfileId: string;
  timeZone: string;
  isAdmin: boolean;
}) {
  const { screening } = home;
  const { movie } = screening;
  const meta = [releaseYear(movie.releaseDate), formatRuntime(movie.runtimeMinutes)]
    .filter(Boolean)
    .join(" · ");
  const proposedBy = proposersLabel(screening.proposers, viewerProfileId);
  const mainProvider = mainProviderId(home.offers);
  let mainProviderLabel: string[] = [];
  if (mainProvider !== null) {
    const name = providerName(home.directory, mainProvider);
    const purchase = purchaseLabel(home.offers, mainProvider);
    mainProviderLabel = [purchase ? `${name} (${purchase.toLowerCase()})` : name];
  }
  const shareText = screeningShareText({
    title: screening.title,
    scheduledFor: screening.scheduledFor,
    providerNames: mainProviderLabel,
    timeZone,
  });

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
          timeZone={timeZone}
        />
        {screening.theme ? <ThemeTag theme={screening.theme} /> : null}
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
        {attendance ? <AttendancePanel attendance={attendance} /> : null}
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
        <Plot overview={movie.overview} fallback={movie.fallbackOverview} />
        <div className="flex flex-wrap gap-3">
          <ShareButton
            text={shareText}
            posterUrl={
              movie.posterPath ? groupApiPath(slug, "/screenings/current/poster") : undefined
            }
          />
          <WhatsAppLink text={shareText} path={groupPath(slug)} />
          {isAdmin ? (
            <GroupLink href="/admin/selections" className={buttonVariants({ size: "lg" })}>
              Gestisci proiezione
            </GroupLink>
          ) : null}
        </div>
      </MovieHero>
    </article>
  );
}
