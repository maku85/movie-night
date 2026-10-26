import { CalendarClock, Clapperboard } from "lucide-react";
import type { Metadata } from "next";
import { AdminAction, AdminInput, AdminTextarea } from "@/components/admin/admin-controls";
import { DrawPanel } from "@/components/admin/draw-panel";
import { MemberDrawControl } from "@/components/admin/member-draw-control";
import { MovieChooser } from "@/components/admin/movie-chooser";
import { RedrawPanel } from "@/components/admin/redraw-panel";
import { ThemeForm } from "@/components/admin/theme-form";
import { ThemeGenreDraw } from "@/components/admin/theme-genre-draw";
import { PageHeader } from "@/components/layout/page-header";
import { MoviePoster } from "@/components/movies/movie-poster";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { actorOf, requireGroupAdmin } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { formatDateTime } from "@/lib/format";
import { nextOccurrence } from "@/lib/scheduling/next-occurrence";
import { loadGenresOrEmpty } from "@/lib/tmdb/server";
import { isFeatureEnabled } from "@/services/feature-service";
import { loadAnnouncedMember } from "@/services/member-draw-service";
import { listMembers } from "@/services/membership-service";
import { activeScreening } from "@/services/screening-queries";
import { defaultWatchedAt } from "@/services/screening-service";
import { getSettings } from "@/services/settings-service";
import { loadActiveTheme } from "@/services/theme-service";

export const metadata: Metadata = { title: "Proiezione · Amministrazione" };

function emptyDateHint(settings: Awaited<ReturnType<typeof getSettings>>): string {
  if (settings.screeningDayOfWeek === null || settings.screeningTime === null) {
    return "Se lo lasci vuoto la data resta da impostare.";
  }
  const next = nextOccurrence(
    {
      dayOfWeek: settings.screeningDayOfWeek,
      time: settings.screeningTime,
      timeZone: settings.timezone,
    },
    new Date(),
  );
  return `Se lo lasci vuoto: ${formatDateTime(next, settings.timezone)}.`;
}

export default async function AdminScreeningPage({
  params,
}: PageProps<"/g/[slug]/admin/selections">) {
  const { slug } = await params;
  const access = await requireGroupAdmin(slug);
  const db = getDb();
  const [screening, settings, varietyOn, memberDrawOn, themeOn, theme, announced] =
    await Promise.all([
      activeScreening(db, access.groupId),
      getSettings(db, actorOf(access)),
      isFeatureEnabled(db, access.groupId, "VARIETY"),
      isFeatureEnabled(db, access.groupId, "MEMBER_DRAW"),
      isFeatureEnabled(db, access.groupId, "THEME"),
      loadActiveTheme(db, access.groupId),
      loadAnnouncedMember(db, access.groupId),
    ]);
  return (
    <>
      <PageHeader title="Proiezione" description="Scegli il prossimo film e gestisci la serata." />
      {screening ? (
        <>
          <Card className="mb-5 flex gap-4 p-5">
            <MoviePoster
              path={screening.posterPath}
              title={screening.title}
              size="w154"
              decorative
              className="w-24 shrink-0 sm:w-32"
            />
            <div className="min-w-0">
              {screening.status === "POSTPONED" ? (
                <StatusBadge tone="warning" icon={CalendarClock}>
                  Posticipata
                </StatusBadge>
              ) : (
                <StatusBadge tone="info" icon={Clapperboard}>
                  Selezionata
                </StatusBadge>
              )}
              <h2 className="mt-1 text-2xl font-semibold text-balance">{screening.title}</h2>
              <p className="mt-2 text-sm">
                {screening.scheduledFor
                  ? `Data: ${formatDateTime(screening.scheduledFor)}`
                  : "Data non impostata"}
              </p>
            </div>
          </Card>
          <div className="space-y-4">
            <Card className="p-5">
              <h2 className="text-section mb-3">Posticipa</h2>
              <AdminAction
                endpoint={`/admin/screenings/${screening.id}/postpone`}
                confirmText="La nuova data viene mostrata a tutto il gruppo."
                success="Proiezione posticipata"
                label="Salva nuova data"
                variant="outline"
              >
                <AdminInput
                  name="scheduledFor"
                  label="Nuova data e ora"
                  type="datetime-local"
                  required
                />
                <AdminTextarea name="reason" label="Motivo (facoltativo)" />
              </AdminAction>
            </Card>
            <Card className="p-5">
              <h2 className="text-section mb-3">Segna come visto</h2>
              <AdminAction
                endpoint={`/admin/screenings/${screening.id}/watched`}
                confirmText="Il film passa nello storico e non potrà più essere proposto."
                success="Segnato come visto"
                label="Segna come visto"
              >
                <AdminInput
                  name="watchedAt"
                  label="Data (facoltativa)"
                  type="datetime-local"
                  hint={`Se lo lasci vuoto: ${formatDateTime(defaultWatchedAt(screening.scheduledFor, new Date()), settings.timezone)}.`}
                />
              </AdminAction>
            </Card>
            {settings.selectionMethod !== "ADMIN_CHOICE" ? (
              <Card className="p-5">
                <h2 className="text-section mb-1">Il film non piace?</h2>
                <p className="text-muted-foreground mb-3 text-sm">
                  Ne esce un altro a sorte, con la stessa data e lo stesso tema. Questo e quelli già
                  scartati non possono uscire di nuovo.
                </p>
                <RedrawPanel screeningId={screening.id} />
              </Card>
            ) : null}
            {/* Apart from the routine actions: this one undoes the selection. */}
            <Card className="border-destructive/40 mt-8 p-5">
              <h2 className="text-section mb-1">Annulla selezione</h2>
              <p className="text-muted-foreground mb-3 text-sm">
                Il film tornerà tra le proposte e potrà essere estratto di nuovo.
              </p>
              <AdminAction
                endpoint={`/admin/screenings/${screening.id}/cancel`}
                confirmText="Il film tornerà tra le proposte e potrà essere estratto di nuovo."
                success="Selezione annullata"
                payload={{ confirm: true }}
                label="Annulla selezione"
                variant="destructive"
              >
                <AdminTextarea name="reason" label="Motivo (facoltativo)" />
              </AdminAction>
            </Card>
          </div>
        </>
      ) : (
        <Card className="p-5">
          <h2 className="text-section">Nessuna proiezione attiva</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            Scegli il prossimo film per il gruppo.
          </p>
          {themeOn ? (
            <section className="mt-4">
              <h3 className="mb-1 font-medium">Tema della serata</h3>
              <p className="text-muted-foreground mb-3 text-sm">
                {theme
                  ? "Il tema annunciato vale per la prossima estrazione."
                  : "Facoltativo: i film proposti devono rispettarlo per essere estratti."}
              </p>
              <div className="mb-4">
                <ThemeGenreDraw current={theme !== null} />
                <p className="text-muted-foreground mt-2 text-sm">
                  Esce un genere a caso, escluso quello delle ultime serate. Il gruppo lo vede nella
                  Home e propone i film che vuole: all’estrazione contano solo quelli di quel
                  genere.
                </p>
              </div>
              <ThemeForm genres={await loadGenresOrEmpty()} current={theme} />
            </section>
          ) : null}
          {memberDrawOn ? (
            <section className="mt-4">
              <h3 className="mb-1 font-medium">Partecipante della serata</h3>
              <p className="text-muted-foreground mb-3 text-sm">
                {announced
                  ? `Tocca a ${announced.member.name}: il film sarà estratto tra quelli che ha proposto.`
                  : "Facoltativo: esce una persona a caso, chi è già uscito aspetta il suo turno. Il gruppo lo vede nella Home e il film sarà estratto tra quelli che ha proposto."}
              </p>
              <MemberDrawControl
                members={await listMembers(db, actorOf(access))}
                announced={announced !== null}
              />
            </section>
          ) : null}
          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            {settings.selectionMethod !== "ADMIN_CHOICE" && (
              <section>
                <h3 className="mb-3 font-medium">Estrazione</h3>
                <DrawPanel
                  offerAvoidRepeats={varietyOn && settings.selectionMethod === "WEIGHTED"}
                  memberAnnounced={announced !== null}
                  genres={themeOn ? [] : await loadGenresOrEmpty()}
                  members={memberDrawOn ? [] : await listMembers(db, actorOf(access))}
                  dateHint={emptyDateHint(settings)}
                />
              </section>
            )}
            <section>
              <h3 className="mb-3 font-medium">Scelta diretta</h3>
              <MovieChooser />
            </section>
          </div>
        </Card>
      )}
    </>
  );
}
