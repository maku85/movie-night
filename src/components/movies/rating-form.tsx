"use client";

import { Star } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { setRatingAction } from "@/app/(app)/g/[slug]/ratings/actions";
import { FormError } from "@/components/forms/field";
import { useGroup } from "@/components/layout/group-context";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { RATING_COMMENT_MAX } from "@/lib/validation/api";

const SCORES = [1, 2, 3, 4, 5] as const;

/**
 * The signed-in member's own vote, from 1 to 5, with an optional comment. Real radio buttons sit
 * under the stars, so keyboards and screen readers work as usual.
 */
export function RatingForm({
  screeningId,
  initial,
}: {
  screeningId: string;
  initial: { score: number; comment: string | null } | null;
}) {
  const { slug } = useGroup();
  const uid = useId();
  const [score, setScore] = useState<number | null>(initial?.score ?? null);
  const [comment, setComment] = useState(initial?.comment ?? "");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (score === null) {
      setError("Scegli un voto da 1 a 5.");
      return;
    }
    setError("");
    startTransition(async () => {
      const result = await setRatingAction(slug, screeningId, score, comment);
      if (result?.error) {
        setError(result.error);
        return;
      }
      toast.success("Voto salvato");
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-3" noValidate>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">Il tuo voto</legend>
        <div className="flex flex-wrap gap-2">
          {SCORES.map((value) => (
            <label key={value} className="relative">
              <input
                type="radio"
                name={`${uid}-score`}
                value={value}
                checked={score === value}
                onChange={() => setScore(value)}
                className="peer sr-only"
              />
              <span
                className={cn(
                  "border-input flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1 rounded-lg border px-3 text-sm font-medium transition-colors",
                  "peer-focus-visible:ring-ring peer-focus-visible:ring-2",
                  score === value
                    ? "border-primary bg-primary text-primary-foreground"
                    : "hover:bg-muted",
                )}
              >
                <Star aria-hidden className="size-4" />
                <span aria-hidden>{value}</span>
                <span className="sr-only">{`${value} su 5`}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-1.5">
        <label htmlFor={`${uid}-comment`} className="text-sm font-medium">
          Commento (facoltativo)
        </label>
        <Textarea
          id={`${uid}-comment`}
          value={comment}
          maxLength={RATING_COMMENT_MAX}
          onChange={(event) => setComment(event.target.value)}
        />
        <p className="text-muted-foreground text-xs tabular-nums">
          {comment.length}/{RATING_COMMENT_MAX}
        </p>
      </div>
      <FormError message={error || null} />
      <Button type="submit" pending={pending} className="w-full py-2 whitespace-normal sm:w-fit">
        {initial ? "Aggiorna il voto" : "Salva il voto"}
      </Button>
    </form>
  );
}
