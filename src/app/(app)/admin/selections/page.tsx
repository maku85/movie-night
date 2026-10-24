import { CalendarClock, Clapperboard } from "lucide-react";
import type { Metadata } from "next";
import { AdminAction, AdminInput, AdminTextarea } from "@/components/admin/admin-controls";
import { AdminNav } from "@/components/admin/admin-nav";
import { DrawPanel } from "@/components/admin/draw-panel";
import { MovieChooser } from "@/components/admin/movie-chooser";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { actorOf, requireAdmin } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { formatDateTime } from "@/lib/format";
import { isFeatureEnabled } from "@/services/feature-service";
import { activeScreening } from "@/services/screening-queries";
import { getSettings } from "@/services/settings-service";
import { loadActiveTheme } from "@/services/theme-service";

export const metadata: Metadata = { title: "Proiezione · Amministrazione" };

export default async function AdminScreeningPage() {
  const access = await requireAdmin();
  const db = getDb();
  const [screening, settings, varietyOn, wheelOn, memberDrawOn, theme] = await Promise.all([
    activeScreening(db, access.groupId),
    getSettings(db, actorOf(access)),
    isFeatureEnabled(db, access.groupId, "VARIETY"),
    isFeatureEnabled(db, access.groupId, "GENRE_WHEEL"),
    isFeatureEnabled(db, access.groupId, "MEMBER_DRAW"),
    loadActiveTheme(db, access.groupId),
  ]);
  return (
    <>
      <PageHeader title="Proiezione" description="Scegli il prossimo film e gestisci la serata." />
      <AdminNav />
      {screening ? (
        <>
          <Card className="mb-5 p-5">
            {screening.status === "POSTPONED" ? (
              <StatusBadge tone="warning" icon={CalendarClock}>
                Posticipata
              </StatusBadge>
            ) : (
              <StatusBadge tone="info" icon={Clapperboard}>
                Selezionata
              </StatusBadge>
            )}
            <h2 className="mt-1 text-xl font-semibold">{screening.title}</h2>
            <p className="mt-2 text-sm">
              {screening.scheduledFor
                ? `Data: ${formatDateTime(screening.scheduledFor)}`
                : "Data non impostata"}
            </p>
          </Card>
          <div className="space-y-4">
            <Card className="p-5">
              <h2 className="text-section mb-3">Posticipa</h2>
              <AdminAction
                endpoint={`/api/admin/screenings/${screening.id}/postpone`}
                confirmText="La nuova data viene mostrata a tutto il gruppo."
                success="Proiezione posticipata"
                label="Salva nuova data"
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
                endpoint={`/api/admin/screenings/${screening.id}/watched`}
                confirmText="Il film passa nello storico e non potrà più essere proposto."
                success="Segnato come visto"
                label="Segna come visto"
                variant="secondary"
              >
                <AdminInput name="watchedAt" label="Data (facoltativa)" type="datetime-local" />
              </AdminAction>
            </Card>
            {/* Apart from the routine actions: this one undoes the selection. */}
            <Card className="border-destructive/40 mt-8 p-5">
              <h2 className="text-section mb-1">Annulla selezione</h2>
              <p className="text-muted-foreground mb-3 text-sm">
                Il film tornerà tra le proposte e potrà essere estratto di nuovo.
              </p>
              <AdminAction
                endpoint={`/api/admin/screenings/${screening.id}/cancel`}
                confirmText="Il film tornerà tra le proposte e potrà essere estratto di nuovo."
                success="Selezione annullata"
                payload={{ confirm: true }}
                label="Annulla selezione"
                variant="destructive"
              >
                <AdminTextarea name="reason" label="Motivo" required />
              </AdminAction>
            </Card>
          </div>
        </>
      ) : (
        <Card className="p-5">
          <h2 className="font-semibold">Nessuna proiezione attiva</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            Scegli il prossimo film per il gruppo.
          </p>
          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            {settings.selectionMethod !== "ADMIN_CHOICE" && (
              <section>
                <h3 className="mb-3 font-medium">Estrazione</h3>
                <DrawPanel
                  offerAvoidRepeats={varietyOn && settings.selectionMethod === "WEIGHTED"}
                  offerGenreWheel={wheelOn}
                  offerMemberDraw={memberDrawOn}
                  themeIsGenre={theme?.genres !== undefined}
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
