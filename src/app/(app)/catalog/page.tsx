import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { ActiveFilters, CatalogFilters } from "@/components/movies/catalog-filters";
import { CatalogViewToggle } from "@/components/movies/catalog-view";
import { CatalogViewScope } from "@/components/movies/catalog-view-scope";
import { requireMember } from "@/lib/auth/guards";
import { getTmdbClient } from "@/lib/tmdb/server";
import { type Genre, TmdbError } from "@/lib/tmdb/types";
import { parseCatalogQueryLeniently } from "@/lib/validation/catalog";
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

export default async function CatalogPage({ searchParams }: PageProps<"/catalog">) {
  const access = await requireMember();
  const query = parseCatalogQueryLeniently(await searchParams);
  const genres = await loadGenres();

  return (
    <>
      <PageHeader
        title="Catalogo"
        description="Cerca un film o scopri cosa c'è sui vostri servizi."
      />
      <CatalogFilters query={query} genres={genres} />
      <ActiveFilters query={query} genres={genres} />
      <div className="mb-4 flex justify-end">
        <CatalogViewToggle />
      </div>
      <CatalogViewScope>
        <Suspense key={JSON.stringify(query)} fallback={<ResultsSkeleton />}>
          <CatalogResults access={access} query={query} />
        </Suspense>
      </CatalogViewScope>
    </>
  );
}
