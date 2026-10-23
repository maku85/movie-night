"use client";

import { Check, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addToWatchlistAction, removeFromWatchlistAction } from "@/app/(app)/watchlist/actions";
import { Button } from "@/components/ui/button";

// Long labels wrap inside narrow cards (two columns on a 360 px phone) instead of overflowing.
const WRAPPING = "h-auto min-h-9 max-w-full py-1.5 text-left whitespace-normal";

/** Adds or removes the signed-in member's own proposal. */
export function WatchlistButton({
  tmdbId,
  movieId,
  proposedByMe,
  size = "sm",
}: {
  tmdbId: number;
  movieId: string;
  proposedByMe: boolean;
  size?: "sm" | "default";
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<{ error: string } | undefined>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result?.error) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="space-y-1">
      {proposedByMe ? (
        <Button
          type="button"
          size={size}
          variant="outline"
          className={WRAPPING}
          pending={pending}
          onClick={() => run(() => removeFromWatchlistAction(movieId))}
        >
          <Check aria-hidden className="size-4" />
          Nella tua lista · Rimuovi
        </Button>
      ) : (
        <Button
          type="button"
          size={size}
          className={WRAPPING}
          pending={pending}
          onClick={() => run(() => addToWatchlistAction(tmdbId))}
        >
          <Plus aria-hidden className="size-4" />
          Aggiungi alla mia lista
        </Button>
      )}
      {error ? (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      ) : null}
    </div>
  );
}
