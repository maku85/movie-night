import { Film } from "lucide-react";
import { EmptyState } from "@/components/layout/empty-state";
import { catalogHref } from "@/components/movies/catalog-href";
import { SwipeDeck } from "@/components/movies/swipe-deck";
import { actorOf, type GroupAccess } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getTmdbClient } from "@/lib/tmdb/server";
import { TmdbError } from "@/lib/tmdb/types";
import { type CatalogQuery, deckFiltersOf } from "@/lib/validation/catalog";
import { getSwipeDeck } from "@/services/swipe-service";

/** The catalog as a deck of cards: the same filters as the grid, one movie at a time. */
export async function CatalogDeck({ access, query }: { access: GroupAccess; query: CatalogQuery }) {
  const filters = deckFiltersOf(query);
  let deck: Awaited<ReturnType<typeof getSwipeDeck>>;
  try {
    deck = await getSwipeDeck(getDb(), getTmdbClient(), actorOf(access), { page: 1, filters });
  } catch (error) {
    if (error instanceof TmdbError) {
      return (
        <EmptyState
          icon={Film}
          title="Il catalogo non risponde"
          description="Non riesco a caricare i film in questo momento. Riprova tra poco."
        />
      );
    }
    throw error;
  }

  return (
    // Keyed by the filters: a deck built for other filters must not keep its cards.
    <SwipeDeck
      key={JSON.stringify(filters)}
      initialCards={deck.cards}
      initialNextPage={deck.nextPage}
      initialOrder={deck.order}
      filters={filters}
      clearFiltersHref={catalogHref({ page: 1, view: "cards" })}
      dismissedHref="/catalog/swipe?view=dismissed"
    />
  );
}
