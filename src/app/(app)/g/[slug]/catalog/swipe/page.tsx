import { Film, Undo2 } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/layout/empty-state";
import { GroupLink } from "@/components/layout/group-context";
import { PageHeader } from "@/components/layout/page-header";
import { SwipeDeck } from "@/components/movies/swipe-deck";
import { actorOf, requireGroupMember } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getTmdbClient } from "@/lib/tmdb/server";
import { TmdbError } from "@/lib/tmdb/types";
import { cleanParams } from "@/lib/validation/catalog";
import { getFeatureStates } from "@/services/feature-service";
import { getSwipeDeck, listDismissed } from "@/services/swipe-service";
import { DismissedList } from "./dismissed-list";

export const metadata: Metadata = { title: "Catalogo a carte" };

export default async function SwipePage({
  params,
  searchParams,
}: PageProps<"/g/[slug]/catalog/swipe">) {
  const { slug } = await params;
  const access = await requireGroupMember(slug);
  const db = getDb();
  const actor = actorOf(access);
  const features = await getFeatureStates(db, actor);
  if (!features.CATALOG_SWIPE.enabled) {
    notFound();
  }

  if (cleanParams(await searchParams).view === "dismissed") {
    const movies = await listDismissed(db, actor);
    return (
      <>
        <PageHeader
          title="Film scartati"
          description="Non compaiono più nel mazzo. Rimettili dentro se hai cambiato idea."
        />
        <p className="mb-4">
          <GroupLink
            href="/catalog/swipe"
            className="text-primary text-sm font-medium underline underline-offset-4"
          >
            Torna al mazzo
          </GroupLink>
        </p>
        {movies.length === 0 ? (
          <EmptyState
            icon={Undo2}
            title="Nessun film scartato"
            description="Quando scarti un film dal mazzo lo ritrovi qui."
          />
        ) : (
          <DismissedList
            movies={movies.map(({ id, tmdbId, title, releaseDate, posterPath }) => ({
              id,
              tmdbId,
              title,
              releaseDate,
              posterPath,
            }))}
          />
        )}
      </>
    );
  }

  const header = (
    <PageHeader
      title="Catalogo a carte"
      description="I film più votati sui servizi del gruppo, uno alla volta."
    />
  );
  let deck: Awaited<ReturnType<typeof getSwipeDeck>>;
  try {
    deck = await getSwipeDeck(db, getTmdbClient(), actor, { page: 1 });
  } catch (error) {
    if (error instanceof TmdbError) {
      return (
        <>
          {header}
          <EmptyState
            icon={Film}
            title="Il catalogo non risponde"
            description="Non riesco a caricare i film in questo momento. Riprova tra poco."
          />
        </>
      );
    }
    throw error;
  }

  return (
    <>
      {header}
      <SwipeDeck
        initialCards={deck.cards}
        initialNextPage={deck.nextPage}
        dismissedHref="/catalog/swipe?view=dismissed"
      />
    </>
  );
}
