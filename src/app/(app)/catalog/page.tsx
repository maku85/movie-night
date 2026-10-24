import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { ActiveFilters, CatalogFilters } from "@/components/movies/catalog-filters";
import { CatalogViewToggle } from "@/components/movies/catalog-view";
import { CatalogViewScope } from "@/components/movies/catalog-view-scope";
import { ThemeBanner } from "@/components/movies/theme-banner";
import { actorOf, requireMember } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getTmdbClient } from "@/lib/tmdb/server";
import { type Genre, TmdbError } from "@/lib/tmdb/types";
import { parseCatalogQueryLeniently } from "@/lib/validation/catalog";
import { getFeatureStates } from "@/services/feature-service";
import { getNextTheme } from "@/services/theme-service";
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
  const db = getDb();
  const theme = await getNextTheme(db, actorOf(access));
  const swipe = (await getFeatureStates(db, actorOf(access))).CATALOG_SWIPE.enabled;

  return (
    <>
      <PageHeader
        title="Catalogo"
        description="Cerca un film o scopri cosa c'è sui vostri servizi."
      />
      {theme ? <ThemeBanner theme={theme} catalogShortcuts /> : null}
      {swipe ? (
        <p className="mb-4 text-sm">
          Preferisci scegliere a colpo d’occhio?{" "}
          <Link
            href="/catalog/swipe"
            className="text-primary font-medium underline underline-offset-4"
          >
            Sfoglia il mazzo di carte
          </Link>
          .
        </p>
      ) : null}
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
