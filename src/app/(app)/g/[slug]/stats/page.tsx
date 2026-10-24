import { BarChart3 } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { StatBars } from "@/components/movies/stat-bars";
import { Card } from "@/components/ui/card";
import { actorOf, requireGroupMember } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { formatRuntime } from "@/lib/format";
import { getFeatureStates } from "@/services/feature-service";
import { getGroupStats } from "@/services/stats-service";

export const metadata: Metadata = { title: "Statistiche" };

/** Below this the numbers say little; the page is shown anyway, with the count up front. */
const FEW_SCREENINGS = 10;
const TOP_GENRES = 8;

const scoreFormat = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 });

export default async function StatsPage({ params }: PageProps<"/g/[slug]/stats">) {
  const { slug } = await params;
  const access = await requireGroupMember(slug);
  const db = getDb();
  const actor = actorOf(access);
  const features = await getFeatureStates(db, actor);
  if (!features.STATS.enabled) {
    notFound();
  }
  const stats = await getGroupStats(db, actor);

  if (stats.screenings === 0) {
    return (
      <>
        <PageHeader title="Statistiche" description="I numeri delle vostre serate." />
        <EmptyState
          icon={BarChart3}
          title="Ancora nessuna serata"
          description="Le statistiche compaiono dopo la prima serata."
        />
      </>
    );
  }

  const hours = formatRuntime(stats.totalMinutes);
  return (
    <>
      <PageHeader title="Statistiche" description="I numeri delle vostre serate." />
      <div className="space-y-6">
        <dl className="grid grid-cols-2 gap-3">
          <Figure label={stats.screenings === 1 ? "Serata" : "Serate"} value={stats.screenings} />
          <Figure
            label="Di cinema"
            value={hours ?? "0 min"}
            note={
              stats.withoutRuntime > 0
                ? `${stats.withoutRuntime} ${stats.withoutRuntime === 1 ? "film senza durata, non contato" : "film senza durata, non contati"}`
                : undefined
            }
          />
        </dl>
        {stats.screenings < FEW_SCREENINGS ? (
          <p className="text-muted-foreground text-sm">
            {`Con ${stats.screenings} ${stats.screenings === 1 ? "serata" : "serate"} i numeri dicono ancora poco: diventano più utili dopo una decina.`}
          </p>
        ) : null}

        <Section title="Generi più visti" hint="Un film con più generi conta in ognuno.">
          {stats.genres.length === 0 ? (
            <Empty>Nessun genere registrato.</Empty>
          ) : (
            <StatBars
              unit={["film", "film"]}
              items={stats.genres.slice(0, TOP_GENRES).map((genre) => ({
                key: String(genre.id),
                name: genre.name,
                count: genre.films,
                note:
                  features.RATINGS.enabled && genre.averageScore !== null
                    ? `voto medio ${scoreFormat.format(genre.averageScore)} su 5`
                    : undefined,
              }))}
            />
          )}
        </Section>

        <Section
          title="Servizi più usati"
          hint="I servizi del gruppo che offrivano il film quando è stato segnato come visto."
        >
          {stats.providers.length === 0 ? (
            <Empty>Nessun servizio registrato.</Empty>
          ) : (
            <StatBars unit={["serata", "serate"]} items={stats.providers} />
          )}
          {stats.unknownPlatform > 0 ? (
            <p className="text-muted-foreground mt-3 text-sm">
              {`Servizio sconosciuto: ${stats.unknownPlatform} ${stats.unknownPlatform === 1 ? "serata" : "serate"}.`}
            </p>
          ) : null}
        </Section>

        {stats.topAttendees ? (
          <Section
            title="Chi c’era più spesso"
            hint="Le presenze confermate “C’ero” sui film visti."
          >
            {stats.topAttendees.length === 0 ? (
              <Empty>Nessuna presenza registrata.</Empty>
            ) : (
              <StatBars unit={["serata", "serate"]} items={stats.topAttendees} />
            )}
          </Section>
        ) : null}

        <Section
          title="Proposte vincenti"
          hint="Quante volte il film di una persona è stato estratto o scelto."
        >
          {stats.luckyProposers.length === 0 ? (
            <Empty>Nessuna proposta registrata.</Empty>
          ) : (
            <StatBars unit={["film", "film"]} items={stats.luckyProposers} />
          )}
        </Section>
      </div>
    </>
  );
}

function Figure({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <Card size="sm" className="px-4">
      <dt className="text-muted-foreground text-meta">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
      {note ? <dd className="text-muted-foreground text-meta">{note}</dd> : null}
    </Card>
  );
}

function Section({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <section className="bg-card space-y-3 rounded-xl border p-4">
      <div>
        <h2 className="text-section">{title}</h2>
        <p className="text-muted-foreground text-meta">{hint}</p>
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-muted-foreground text-sm">{children}</p>;
}
