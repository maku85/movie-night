import { History } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { MoviePoster } from "@/components/movies/movie-poster";
import { buttonVariants } from "@/components/ui/button";
import { actorOf, requireMember } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { formatDate, proposersLabel, releaseYear } from "@/lib/format";
import { historyQuerySchema } from "@/lib/validation/api";
import { listScreeningHistory } from "@/services/screening-service";

export const metadata: Metadata = { title: "Storico" };

export default async function HistoryPage({ searchParams }: PageProps<"/history">) {
  const access = await requireMember();
  const parsed = historyQuerySchema.safeParse(await searchParams);
  const history = await listScreeningHistory(
    getDb(),
    actorOf(access),
    parsed.success ? parsed.data : {},
  );
  return (
    <>
      <PageHeader title="Storico" description="I film che avete già guardato insieme." />
      {history.items.length === 0 ? (
        <EmptyState
          icon={History}
          title="Ancora nessun film guardato"
          description="Dopo la prima serata, il film comparirà qui."
        />
      ) : (
        <ol className="space-y-4">
          {history.items.map((item) => (
            <li
              key={item.screeningId}
              className="bg-card grid grid-cols-[5rem_1fr] gap-4 rounded-xl border p-3 sm:grid-cols-[7rem_1fr]"
            >
              <MoviePoster
                path={item.movie.posterPath}
                title={item.movie.title}
                decorative
                size="w154"
              />
              <div className="min-w-0 space-y-1">
                <h2 className="font-semibold">{item.movie.title}</h2>
                <p className="text-muted-foreground text-sm">
                  {[releaseYear(item.movie.releaseDate), `Visto il ${formatDate(item.watchedAt)}`]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {item.scheduledFor && (
                  <p className="text-muted-foreground text-sm">
                    Serata prevista: {formatDate(item.scheduledFor)}
                  </p>
                )}
                <p className="text-muted-foreground text-sm">
                  {item.selectionSource === "ADMIN"
                    ? `Scelto da ${item.selectedByName ?? "un amministratore"}`
                    : "Estratto a sorte"}
                </p>
                {proposersLabel(item.proposers, access.profile.id) && (
                  <p className="text-muted-foreground text-sm">
                    {proposersLabel(item.proposers, access.profile.id)}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
      {history.totalPages > 1 && (
        <nav
          aria-label="Pagine dello storico"
          className="mt-6 flex items-center justify-between gap-3"
        >
          {history.page > 1 ? (
            <Link
              className={buttonVariants({ variant: "outline" })}
              href={`/history?page=${history.page - 1}`}
            >
              Precedente
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted-foreground text-sm">
            Pagina {history.page} di {history.totalPages}
          </span>
          {history.page < history.totalPages ? (
            <Link
              className={buttonVariants({ variant: "outline" })}
              href={`/history?page=${history.page + 1}`}
            >
              Successiva
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}
