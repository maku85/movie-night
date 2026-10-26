import type { ReactNode } from "react";
import { StatBars } from "@/components/movies/stat-bars";
import { formatRuntime } from "@/lib/format";
import type { MyListStats } from "@/lib/stats/my-list";

const TOP_GENRES = 5;

function Figure({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="bg-background rounded-lg border px-4 py-3">
      <dt className="text-muted-foreground text-meta">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
      {note ? <dd className="text-muted-foreground text-meta">{note}</dd> : null}
    </div>
  );
}

/** The numbers of one person's list: how many films, how long, which genres. */
export function ListStats({
  stats,
  own = false,
  name,
}: {
  stats: MyListStats;
  /** The viewer's own list: "your" instead of the name. */
  own?: boolean;
  name?: string;
}) {
  if (stats.movies === 0 && stats.watched === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        {own
          ? "Non hai ancora proposto nessun film: i numeri compaiono appena ne aggiungi uno."
          : `${name ?? "Questa persona"} non ha ancora proposto nessun film.`}
      </p>
    );
  }
  return (
    <>
      <dl className="grid grid-cols-2 gap-3">
        <Figure label="Film in lista" value={stats.movies} />
        <Figure
          label={own ? "Tuoi film già visti" : "Film già visti"}
          value={stats.watched}
          note={own ? "Proposti da te, visti dal gruppo." : "Proposti, visti dal gruppo."}
        />
        <Figure label="Di cinema" value={formatRuntime(stats.totalMinutes) ?? "0 min"} />
        <Figure
          label="Durata media"
          value={formatRuntime(stats.averageMinutes) ?? "–"}
          note={
            stats.withoutRuntime > 0
              ? `${stats.withoutRuntime} ${stats.withoutRuntime === 1 ? "film senza durata, non contato" : "film senza durata, non contati"}`
              : undefined
          }
        />
      </dl>
      {stats.genres.length > 0 ? (
        <div className="space-y-2">
          <h3 className="text-sm font-medium">
            {own ? "Generi della tua lista" : "Generi della lista"}
          </h3>
          <StatBars
            unit={["film", "film"]}
            items={stats.genres.slice(0, TOP_GENRES).map((genre) => ({
              key: String(genre.id),
              name: genre.name,
              count: genre.films,
            }))}
          />
        </div>
      ) : null}
    </>
  );
}
