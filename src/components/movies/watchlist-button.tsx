"use client";

import { Bookmark, BookmarkCheck, Check, Plus } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  addToWatchlistAction,
  removeFromWatchlistAction,
} from "@/app/(app)/g/[slug]/watchlist/actions";
import { useGroup } from "@/components/layout/group-context";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Adds or removes the signed-in member's own proposal.
 * `icon` is the round bookmark on a poster; `full` is the labelled button of the movie page;
 * `remove` is the quiet one-way button of the lists, shown only on the member's own proposals.
 * The state flips at once and goes back, with a toast, if the server refuses. The server action
 * refreshes the page, so the real state arrives before the transition ends.
 */
export function WatchlistButton({
  tmdbId,
  movieId,
  proposedByMe,
  variant = "full",
  className,
}: {
  tmdbId: number;
  movieId: string;
  proposedByMe: boolean;
  variant?: "icon" | "full" | "remove";
  className?: string;
}) {
  const { slug } = useGroup();
  const [inList, setInList] = useOptimistic(proposedByMe);
  const [pending, startTransition] = useTransition();
  // The pop plays on a tap, not when a card that is already in the list first appears.
  const [tapped, setTapped] = useState(false);

  function toggle() {
    if (pending) {
      return;
    }
    const adding = !inList;
    setTapped(adding);
    startTransition(async () => {
      setInList(adding);
      const result = adding
        ? await addToWatchlistAction(slug, tmdbId)
        : await removeFromWatchlistAction(slug, movieId);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success(adding ? "Aggiunto alla tua lista" : "Rimosso dalla tua lista");
    });
  }

  if (variant === "remove") {
    return (
      <Button
        type="button"
        size="icon"
        variant="ghost"
        aria-label="Rimuovi dalla mia lista"
        disabled={!inList}
        className={cn("text-group rounded-full", className)}
        onClick={toggle}
      >
        <BookmarkCheck aria-hidden />
      </Button>
    );
  }

  if (variant === "icon") {
    return (
      <Button
        type="button"
        size="icon"
        variant={inList ? "default" : "secondary"}
        aria-label={inList ? "Rimuovi dalla mia lista" : "Aggiungi alla mia lista"}
        className={cn("shadow-raised rounded-full", className)}
        onClick={toggle}
      >
        <Bookmark
          aria-hidden
          className={cn(inList && "fill-current", inList && tapped && "animate-pop")}
        />
      </Button>
    );
  }

  return (
    <Button
      type="button"
      size="lg"
      variant={inList ? "outline" : "default"}
      className={cn("w-full py-2 whitespace-normal", className)}
      onClick={toggle}
    >
      {inList ? <Check aria-hidden /> : <Plus aria-hidden />}
      {inList ? "Rimuovi dalla mia lista" : "Aggiungi alla mia lista"}
    </Button>
  );
}
