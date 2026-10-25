"use client";

import { Bookmark, Film, Loader2, X } from "lucide-react";
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  dismissAction,
  likeAction,
  loadDeckAction,
} from "@/app/(app)/g/[slug]/catalog/swipe/actions";
import { EmptyState } from "@/components/layout/empty-state";
import { GroupLink, useGroup } from "@/components/layout/group-context";
import { MoviePoster } from "@/components/movies/movie-poster";
import { Button } from "@/components/ui/button";
import { joinNames, releaseYear, withHiddenProposers } from "@/lib/format";
import { decideSwipe, decisionForKey, type SwipeDecision } from "@/lib/swipe";
import type { SurpriseOrder } from "@/lib/swipe-order";
import type { DeckFilters } from "@/lib/validation/catalog";
import type { SwipeCard } from "@/services/swipe-service";

const LEAVE_MS = 180;
const LOW_WATER = 3;
const scoreFormat = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 });

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * The deck of the catalog. A swipe is never the only way: the two buttons and the arrow keys do
 * the same, and every choice is announced. The server decides what goes in the deck and refuses
 * what is not eligible, so a stale card is turned away with a message and put back.
 */
export function SwipeDeck({
  initialCards,
  initialNextPage,
  initialOrder,
  dismissedHref,
  filters = {},
  clearFiltersHref,
}: {
  initialCards: SwipeCard[];
  initialNextPage: number | null;
  /** Where a surprise deck started; sent back with each request for more cards. */
  initialOrder?: SurpriseOrder;
  dismissedHref: string;
  /** The catalog filters the deck was built with; the next pages are asked with the same. */
  filters?: DeckFilters;
  /** Where "remove the filters" leads, shown when the filters left nothing to swipe. */
  clearFiltersHref?: string;
}) {
  const { slug } = useGroup();
  const [queue, setQueue] = useState(initialCards);
  const [nextPage, setNextPage] = useState(initialNextPage);
  const [order, setOrder] = useState(initialOrder);
  const [loadFailed, setLoadFailed] = useState(false);
  const [dx, setDx] = useState(0);
  const [leaving, setLeaving] = useState<SwipeDecision | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const loadingRef = useRef(false);
  const known = useRef(new Set(initialCards.map((card) => card.movieId)));
  const cardRef = useRef<HTMLDivElement>(null);
  const refocus = useRef(false);
  const drag = useRef<{ startX: number; pointerId: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const top = queue[0];

  useEffect(() => () => clearTimeout(timer.current), []);

  // Ask for more while a few cards are still left, so the next one is never waited for.
  useEffect(() => {
    if (nextPage === null || loadFailed || queue.length > LOW_WATER || loadingRef.current) {
      return;
    }
    loadingRef.current = true;
    loadDeckAction(slug, nextPage, filters, order).then((result) => {
      loadingRef.current = false;
      if ("error" in result) {
        setLoadFailed(true);
        toast.error(result.error);
        return;
      }
      const fresh = result.cards.filter((card) => !known.current.has(card.movieId));
      for (const card of fresh) {
        known.current.add(card.movieId);
      }
      setQueue((current) => [...current, ...fresh]);
      setNextPage(result.nextPage);
      setOrder(result.order);
    });
  }, [nextPage, loadFailed, queue.length, slug, filters, order]);

  // After a keyboard choice the next card takes the focus, otherwise it would be lost.
  const topId = top?.movieId;
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the card on top changes
  useEffect(() => {
    if (refocus.current && cardRef.current) {
      cardRef.current.focus();
    }
    refocus.current = false;
  }, [topId]);

  function decide(decision: SwipeDecision) {
    if (!top || leaving) {
      return;
    }
    const card = top;
    refocus.current = document.activeElement === cardRef.current;
    setLeaving(decision);
    timer.current = setTimeout(
      () => {
        setQueue((current) => current.filter((c) => c.movieId !== card.movieId));
        setLeaving(null);
        setDx(0);
      },
      prefersReducedMotion() ? 0 : LEAVE_MS,
    );
    const upNext = queue[1] ? ` Prossimo film: ${queue[1].title}.` : "";
    setAnnouncement(
      `${decision === "like" ? "Aggiunto alla tua lista" : "Scartato"}: ${card.title}.${upNext}`,
    );
    const request =
      decision === "like" ? likeAction(slug, card.tmdbId) : dismissAction(slug, card.movieId);
    request.then((result) => {
      if (result?.error) {
        toast.error(result.error);
        setAnnouncement(`${card.title} non è stato salvato: ${result.error}`);
        setQueue((current) =>
          current.some((c) => c.movieId === card.movieId) ? current : [card, ...current],
        );
      }
    });
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const decision = decisionForKey(event.nativeEvent);
    if (decision) {
      event.preventDefault();
      decide(decision);
    }
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (leaving || (event.target as HTMLElement).closest("a, button")) {
      return;
    }
    drag.current = { startX: event.clientX, pointerId: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId === event.pointerId) {
      setDx(event.clientX - drag.current.startX);
    }
  }

  function onPointerEnd(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId !== event.pointerId) {
      return;
    }
    drag.current = null;
    const decision =
      event.type === "pointerup" ? decideSwipe(dx, event.currentTarget.offsetWidth) : null;
    if (decision) {
      decide(decision);
    } else {
      setDx(0);
    }
  }

  if (!top) {
    if (nextPage !== null && !loadFailed) {
      return (
        <p
          role="status"
          className="text-muted-foreground flex items-center justify-center gap-2 py-16 text-sm"
        >
          <Loader2 aria-hidden className="size-4 animate-spin" />
          Cerco altri film…
        </p>
      );
    }
    if (loadFailed) {
      return (
        <EmptyState
          icon={Film}
          title="Non riesco a caricare altri film"
          description="Il catalogo non risponde. Riprova tra poco."
        >
          <Button
            type="button"
            onClick={() => {
              setLoadFailed(false);
            }}
          >
            Riprova
          </Button>
        </EmptyState>
      );
    }
    const filtered = Object.keys(filters).length > 0 && clearFiltersHref;
    return (
      <EmptyState
        icon={Film}
        title={filtered ? "Nessun altro film con questi filtri" : "Hai visto tutto il mazzo"}
        description={
          filtered
            ? "Non ci sono altri film sui servizi del gruppo con questi filtri che non hai già deciso. Prova a toglierne qualcuno."
            : "Non ci sono altri film disponibili sui servizi del gruppo che non hai già deciso."
        }
      >
        {filtered ? (
          <p className="mb-3">
            <GroupLink
              href={clearFiltersHref}
              className="text-primary text-sm font-medium underline underline-offset-4"
            >
              Azzera i filtri
            </GroupLink>
          </p>
        ) : null}
        <GroupLink
          href={dismissedHref}
          className="text-primary text-sm font-medium underline underline-offset-4"
        >
          Rivedi gli scartati
        </GroupLink>
      </EmptyState>
    );
  }

  const year = releaseYear(top.releaseDate);
  const transform = leaving
    ? `translateX(${leaving === "like" ? "120%" : "-120%"}) rotate(${leaving === "like" ? 12 : -12}deg)`
    : `translateX(${dx}px) rotate(${dx / 25}deg)`;

  return (
    <section aria-label="Mazzo dei film" onKeyDown={onKeyDown} className="mx-auto max-w-md">
      <p className="text-muted-foreground mb-3 text-sm">
        Trascina a destra per aggiungere il film alla tua lista, a sinistra per scartarlo. Oppure
        usa i pulsanti, oppure seleziona la carta e usa le frecce ← →.
      </p>
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls, this is a card */}
      <div
        ref={cardRef}
        key={top.movieId}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the card takes focus so the arrow keys work on it
        tabIndex={0}
        role="group"
        aria-roledescription="carta"
        aria-label={`${top.title}. ${queue.length === 1 && nextPage === null ? "Ultimo film" : "Film"} del mazzo`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        style={{ transform, touchAction: "pan-y" }}
        className={`bg-card border-border shadow-raised focus-visible:ring-ring flex cursor-grab gap-4 rounded-2xl border p-3 select-none focus-visible:ring-2 focus-visible:outline-none active:cursor-grabbing ${
          leaving
            ? "transition-transform duration-200 ease-in"
            : dx === 0
              ? "transition-transform duration-150"
              : ""
        }`}
      >
        <div className="pointer-events-none w-2/5 shrink-0">
          <MoviePoster path={top.posterPath} title={top.title} decorative />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <h2 className="text-section leading-snug break-words">{top.title}</h2>
          <p className="text-muted-foreground text-meta">
            {[
              year,
              top.voteAverage !== null ? `Voto ${scoreFormat.format(top.voteAverage)}/10` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {top.providers.length > 0 ? (
            <p className="text-sm">
              <span className="sr-only">Disponibile su </span>
              {top.providers.join(", ")}
            </p>
          ) : null}
          {top.proposedBy.length + top.hiddenProposers > 0 ? (
            <p className="text-sm">
              Già proposto da {joinNames(withHiddenProposers(top.proposedBy, top.hiddenProposers))}
              {top.raisesOdds ? (
                <span className="text-muted-foreground block text-xs">
                  Aggiungendolo aumenti le sue probabilità.
                </span>
              ) : null}
            </p>
          ) : null}
          {top.overview ? (
            <p className="text-muted-foreground line-clamp-5 text-sm">{top.overview}</p>
          ) : null}
          <GroupLink
            href={`/movies/${top.tmdbId}`}
            className="text-primary inline-block text-sm font-medium underline underline-offset-4"
          >
            Scheda del film
          </GroupLink>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap justify-center gap-3">
        <Button
          type="button"
          size="lg"
          variant="outline"
          className="min-w-0 flex-1 py-2 whitespace-normal"
          onClick={() => decide("dismiss")}
        >
          <X aria-hidden />
          Non mi interessa
        </Button>
        <Button
          type="button"
          size="lg"
          className="min-w-0 flex-1 py-2 whitespace-normal"
          onClick={() => decide("like")}
        >
          <Bookmark aria-hidden />
          Aggiungi alla mia lista
        </Button>
      </div>
      <p className="mt-4 text-center">
        <GroupLink
          href={dismissedHref}
          className="text-muted-foreground hover:text-foreground text-sm underline underline-offset-4"
        >
          Rivedi gli scartati
        </GroupLink>
      </p>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </section>
  );
}
