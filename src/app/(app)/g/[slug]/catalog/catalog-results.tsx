import { SearchX, TriangleAlert, Tv } from "lucide-react";
import { EmptyState } from "@/components/layout/empty-state";
import { GroupLink } from "@/components/layout/group-context";
import { MovieCard } from "@/components/movies/movie-card";
import { Pagination } from "@/components/movies/pagination";
import type { GroupAccess } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { DomainError, userMessage } from "@/lib/errors";
import { getTmdbClient } from "@/lib/tmdb/server";
import { TmdbError } from "@/lib/tmdb/types";
import type { CatalogQuery } from "@/lib/validation/catalog";
import { browseCatalog } from "@/services/catalog-service";
import { loadProviderDirectory } from "@/services/provider-service";
import { consumeRateLimit } from "@/services/rate-limit-service";

export async function CatalogResults({
  access,
  query,
}: {
  access: GroupAccess;
  query: CatalogQuery;
}) {
  const db = getDb();
  const client = getTmdbClient();

  let page: Awaited<ReturnType<typeof browseCatalog>>;
  try {
    await consumeRateLimit(db, {
      key: `catalog:${access.profile.id}`,
      limit: 30,
      windowSeconds: 60,
    });
    page = await browseCatalog(db, client, {
      groupId: access.groupId,
      viewerProfileId: access.profile.id,
      query: query.q,
      page: query.page,
      genreId: query.genre,
      year: query.year,
      sort: query.sort,
      minRating: query.minRating,
      maxRuntimeMinutes: query.maxRuntime,
      language: query.language,
    });
  } catch (error) {
    if (error instanceof TmdbError) {
      console.error("TMDB request failed:", error.kind);
      return (
        <EmptyState
          icon={TriangleAlert}
          title="Catalogo non raggiungibile"
          description="Non riusciamo a contattare TMDB in questo momento. Riprova tra poco."
        />
      );
    }
    if (error instanceof DomainError && error.code === "RATE_LIMITED") {
      return (
        <EmptyState icon={TriangleAlert} title="Troppe ricerche" description={userMessage(error)} />
      );
    }
    throw error;
  }

  if (!page.providersConfigured && page.mode === "discover") {
    return (
      <EmptyState
        icon={Tv}
        title="Nessun servizio di streaming configurato"
        description={
          access.role === "ADMIN"
            ? "Il gruppo non ha ancora scelto i suoi servizi di streaming: finché non lo fa, il catalogo non sa quali film sono disponibili."
            : "Chiedi a un amministratore di scegliere i servizi di streaming del gruppo."
        }
      />
    );
  }

  if (page.items.length === 0) {
    const hasMorePages = page.mode === "discover" && page.page < Math.min(page.totalPages, 500);
    return hasMorePages ? (
      <section aria-label="Risultati">
        <EmptyState
          icon={SearchX}
          title="Nessun film disponibile in questa pagina"
          description="Nessun film di questa pagina è in streaming sui servizi del gruppo. Prova la pagina successiva."
        />
        <Pagination query={query} page={page.page} totalPages={Math.min(page.totalPages, 500)} />
      </section>
    ) : (
      <EmptyState
        icon={SearchX}
        title={page.mode === "search" ? "Nessun risultato" : "Nessun film da mostrare"}
        description={
          page.mode === "search"
            ? "Prova con un altro titolo o togli qualche filtro."
            : "Non ci sono film con questi filtri sui servizi del gruppo."
        }
      />
    );
  }

  const directory = await loadProviderDirectory(client, page.region, page.groupProviders);
  return (
    <section aria-label="Risultati">
      <p className="text-muted-foreground mb-4 text-sm">
        {page.mode === "discover"
          ? "In streaming sui servizi del gruppo"
          : `${page.totalResults} ${page.totalResults === 1 ? "risultato" : "risultati"}`}
      </p>
      {/* The list view is one card per row, two from a wide screen. */}
      <ul className="grid grid-cols-2 gap-x-3 gap-y-6 group-data-[catalog-view=list]/catalog:grid-cols-1! group-data-[catalog-view=list]/catalog:gap-y-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 xl:group-data-[catalog-view=list]/catalog:grid-cols-2!">
        {page.items.map((item) => (
          <MovieCard
            key={item.tmdbId}
            item={item}
            directory={directory}
            viewerProfileId={access.profile.id}
          />
        ))}
      </ul>
      <Pagination query={query} page={page.page} totalPages={Math.min(page.totalPages, 500)} />
      {page.mode === "search" && page.items.length < 20 && page.totalPages > 1 ? (
        <p className="text-muted-foreground mt-4 text-xs">
          Alcuni risultati possono essere nascosti dai filtri.{" "}
          <GroupLink href="/catalog" className="underline underline-offset-4">
            Azzera i filtri
          </GroupLink>
        </p>
      ) : null}
    </section>
  );
}
