import type { Metadata } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { ActiveFilters, CatalogFilters } from "@/components/movies/catalog-filters";
import { catalogHref } from "@/components/movies/catalog-href";
import { CatalogViewToggle } from "@/components/movies/catalog-view";
import { CatalogViewScope } from "@/components/movies/catalog-view-scope";
import { ThemeBanner } from "@/components/movies/theme-banner";
import { actorOf, requireGroupMember } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { groupPath } from "@/lib/group-path";
import { getTmdbClient } from "@/lib/tmdb/server";
import { type Genre, TmdbError } from "@/lib/tmdb/types";
import { parseCatalogQueryLeniently } from "@/lib/validation/catalog";
import { getFeatureStates } from "@/services/feature-service";
import { getNextTheme } from "@/services/theme-service";
import { CatalogDeck } from "./catalog-deck";
import { CatalogResults } from "./catalog-results";
import { ResultsSkeleton } from "./results-skeleton";

export const metadata: Metadata = { title: "Catalogo" };

async function loadGenres(): Promise<Genre[]> {
  try {
    return await getTmdbClient().getGenres();
  } catch (error) {
    if (error instanceof TmdbError) {
      return [];
    }
    throw error;
  }
}

export default async function CatalogPage({
  params,
  searchParams,
}: PageProps<"/g/[slug]/catalog">) {
  const { slug } = await params;
  const access = await requireGroupMember(slug);
  const parsed = parseCatalogQueryLeniently(await searchParams);
  const genres = await loadGenres();
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const db = getDb();
  const theme = await getNextTheme(db, actorOf(access));
  const swipe = (await getFeatureStates(db, actorOf(access))).CATALOG_SWIPE.enabled;
  // The deck is offered only when the group has it; without it `view=cards` is just ignored.
  const cards = swipe && parsed.view === "cards";
  // "A sorpresa" is the deck's own order: the grid and the list ignore it.
  const query = cards || parsed.sort !== "surprise" ? parsed : { ...parsed, sort: undefined };
  // The deck has no text search or paging, so the links into it carry the filters only.
  const toCards = catalogHref({ ...query, q: undefined, page: 1, view: "cards" });
  const toResults = catalogHref({ ...query, view: undefined, page: 1 });

  return (
    <>
      <PageHeader
        title="Catalogo"
        description="Cerca un film o scopri cosa c'è sui vostri servizi."
      />
      {theme ? (
        <ThemeBanner theme={theme} catalogShortcuts view={cards ? "cards" : undefined} />
      ) : null}
      <CatalogFilters
        query={query}
        genres={genres}
        action={groupPath(slug, "/catalog")}
        cards={cards}
      />
      <ActiveFilters query={query} genres={genres} cards={cards} />
      <div className="mb-4 flex justify-end">
        <CatalogViewToggle
          cards={swipe ? { active: cards, cardsHref: toCards, resultsHref: toResults } : undefined}
        />
      </div>
      {cards ? (
        <Suspense key={toCards} fallback={<ResultsSkeleton />}>
          <CatalogDeck access={access} query={query} />
        </Suspense>
      ) : (
        <CatalogViewScope nonce={nonce}>
          <Suspense key={JSON.stringify(query)} fallback={<ResultsSkeleton />}>
            <CatalogResults access={access} query={query} />
          </Suspense>
        </CatalogViewScope>
      )}
    </>
  );
}
