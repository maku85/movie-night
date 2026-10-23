"use client";

import { Check, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addToWatchlistAction, removeFromWatchlistAction } from "@/app/(app)/watchlist/actions";
import { Button } from "@/components/ui/button";

// Long labels wrap inside narrow cards (two columns on a 360 px phone) instead of overflowing.
const WRAPPING = "h-auto min-h-7 max-w-full py-1 text-left whitespace-normal";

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
          disabled={pending}
          onClick={() => run(() => removeFromWatchlistAction(movieId))}
        >
          <Check aria-hidden className="size-4" />
          {pending ? "Un attimo…" : "Nella tua lista · Rimuovi"}
        </Button>
      ) : (
        <Button
          type="button"
          size={size}
          className={WRAPPING}
          disabled={pending}
          onClick={() => run(() => addToWatchlistAction(tmdbId))}
        >
          <Plus aria-hidden className="size-4" />
          {pending ? "Un attimo…" : "Aggiungi alla mia lista"}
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
