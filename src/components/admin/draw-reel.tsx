"use client";

import { useEffect, useRef, useState } from "react";
import { MoviePoster } from "@/components/movies/movie-poster";
import { cn } from "@/lib/utils";

/** Spin at most 1.5 s (G3), then hold the winner long enough to read the title. */
export const SPIN_MS = 1400;
export const HOLD_MS = 900;

const SLOTS = 20;
// A slot is a 7 rem poster plus a 0.5 rem gap; the strip is anchored at the middle of the window.
const POSTER_REM = 7;
const SLOT_REM = 7.5;
const centred = (index: number) => `translateX(-${index * SLOT_REM + POSTER_REM / 2}rem)`;

type Phase = "ready" | "spinning" | "landed";

/**
 * Stages a draw that the server has already made: posters scroll fast and slow down onto the
 * winner. Nothing here picks anything; the last slot is always the winner it is given.
 * Only `transform` and `opacity` change. With reduced motion the result shows at once.
 */
export function DrawReel({
  decoys,
  winner,
  onFinished,
}: {
  /** Poster paths to scroll past, in a fixed order. */
  decoys: string[];
  winner: { title: string; posterPath: string | null };
  onFinished: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("ready");
  const finished = useRef(onFinished);
  finished.current = onFinished;

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    let frame = 0;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setPhase("landed");
      timers.push(setTimeout(() => finished.current(), HOLD_MS));
    } else {
      // Two frames: the browser must paint the starting position before the move begins.
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => setPhase("spinning"));
      });
      timers.push(setTimeout(() => setPhase("landed"), SPIN_MS));
      timers.push(setTimeout(() => finished.current(), SPIN_MS + HOLD_MS));
    }
    return () => {
      cancelAnimationFrame(frame);
      for (const timer of timers) clearTimeout(timer);
    };
  }, []);

  const slots: (string | null)[] = Array.from({ length: SLOTS - 1 }, (_, i) =>
    decoys.length > 0 ? decoys[i % decoys.length] : null,
  );
  slots.push(winner.posterPath);
  const last = SLOTS - 1;
  const moved = phase !== "ready";

  return (
    <div className="space-y-3">
      <p role="status" className="sr-only">
        {phase === "landed" ? `Estratto: ${winner.title}` : "Estrazione in corso"}
      </p>
      <div
        aria-hidden
        className="bg-card-elevated relative h-52 overflow-hidden rounded-xl [mask-image:linear-gradient(to_right,transparent,black_20%,black_80%,transparent)]"
      >
        <div
          className="absolute inset-y-0 left-1/2 flex items-center will-change-transform"
          style={{
            transform: centred(moved ? last : 0),
            transition:
              phase === "spinning"
                ? `transform ${SPIN_MS}ms cubic-bezier(0.1, 0.7, 0.2, 1)`
                : "none",
          }}
        >
          {slots.map((path, index) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed strip, never reordered
              key={index}
              className={cn(
                "mr-2 w-28 shrink-0 transition-[opacity,transform] duration-250 ease-out",
                phase === "landed" && (index === last ? "scale-110" : "opacity-40"),
              )}
            >
              <MoviePoster
                path={path}
                title=""
                size="w154"
                decorative
                className={cn(phase === "landed" && index === last && "ring-primary ring-2")}
              />
            </div>
          ))}
        </div>
      </div>
      <p
        aria-hidden
        className={cn(
          "text-center font-semibold",
          phase === "landed" ? "animate-reveal-in" : "invisible",
        )}
      >
        {winner.title}
      </p>
    </div>
  );
}
