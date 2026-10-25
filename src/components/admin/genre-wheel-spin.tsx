"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** Spin at most 1.5 s (G3); the hold is shorter than the reel's because the poster reel follows. */
export const WHEEL_SPIN_MS = 1400;
export const WHEEL_HOLD_MS = 700;

const SIZE = 300;
const CENTER = SIZE / 2;
const RADIUS = 146;
const TURNS = 3;

const point = (degrees: number, radius: number) => {
  const radians = ((degrees - 90) * Math.PI) / 180;
  return `${(CENTER + radius * Math.cos(radians)).toFixed(2)} ${(CENTER + radius * Math.sin(radians)).toFixed(2)}`;
};

/** The sector `index` of `count`, clockwise from the top. */
function sectorPath(index: number, count: number): string {
  const step = 360 / count;
  return `M ${CENTER} ${CENTER} L ${point(index * step, RADIUS)} A ${RADIUS} ${RADIUS} 0 0 1 ${point((index + 1) * step, RADIUS)} Z`;
}

/** Turns that put the middle of sector `index` under the pointer at the top. */
export function landingAngle(index: number, count: number): number {
  return 360 * TURNS - (index + 0.5) * (360 / count);
}

type Phase = "ready" | "spinning" | "landed";

/**
 * Stages the genre the server has already drawn: a wheel turns and slows down until the winning
 * genre sits under the pointer. Nothing here picks anything; `winner` is always where it stops.
 * Only `transform` and `opacity` change. With reduced motion the result shows at once.
 */
export function GenreWheelSpin({
  labels,
  winnerIndex,
  subject = "genere",
  onFinished,
}: {
  /** What is written on the sectors, in a fixed order. */
  labels: string[];
  /** The sector the wheel stops on. */
  winnerIndex: number;
  /** What the wheel draws, for the screen reader. */
  subject?: "genere" | "partecipante";
  onFinished: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("ready");
  const finished = useRef(onFinished);
  finished.current = onFinished;
  const winner = labels[winnerIndex] ?? "";

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    let frame = 0;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPhase("landed");
      timers.push(setTimeout(() => finished.current(), WHEEL_HOLD_MS));
    } else {
      // Two frames: the browser must paint the starting position before the move begins.
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => setPhase("spinning"));
      });
      timers.push(setTimeout(() => setPhase("landed"), WHEEL_SPIN_MS));
      timers.push(setTimeout(() => finished.current(), WHEEL_SPIN_MS + WHEEL_HOLD_MS));
    }
    return () => {
      cancelAnimationFrame(frame);
      for (const timer of timers) clearTimeout(timer);
    };
  }, []);

  const count = labels.length;
  const step = 360 / count;
  const fontSize = count > 14 ? 9 : 11;
  const moved = phase !== "ready";

  return (
    <div className="space-y-3">
      <p role="status" className="sr-only">
        {phase === "landed"
          ? `${subject === "genere" ? "Genere estratto" : "Partecipante estratto"}: ${winner}`
          : `Estrazione del ${subject} in corso`}
      </p>
      <div aria-hidden className="relative mx-auto aspect-square w-full max-w-72">
        <div
          className="size-full will-change-transform"
          style={{
            transform: `rotate(${moved ? landingAngle(winnerIndex, count) : 0}deg)`,
            transition:
              phase === "spinning"
                ? `transform ${WHEEL_SPIN_MS}ms cubic-bezier(0.1, 0.7, 0.2, 1)`
                : "none",
          }}
        >
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="size-full" role="presentation">
            {labels.map((name, index) => {
              const fill =
                phase === "landed" && index === winnerIndex
                  ? "fill-primary/40"
                  : index % 2 === 0
                    ? "fill-card"
                    : "fill-card-elevated";
              const middle = (index + 0.5) * step;
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: a fixed wheel, and two members can share a name
                <g key={index}>
                  {count === 1 ? (
                    <circle
                      cx={CENTER}
                      cy={CENTER}
                      r={RADIUS}
                      className={cn(fill, "stroke-border")}
                    />
                  ) : (
                    <path d={sectorPath(index, count)} className={cn(fill, "stroke-border")} />
                  )}
                  <text
                    x={CENTER + 34}
                    y={CENTER}
                    dominantBaseline="central"
                    fontSize={fontSize}
                    className="fill-foreground"
                    transform={`rotate(${middle - 90} ${CENTER} ${CENTER})`}
                  >
                    {name}
                  </text>
                </g>
              );
            })}
            <circle cx={CENTER} cy={CENTER} r={22} className="fill-background stroke-border" />
          </svg>
        </div>
        <div
          className="border-t-primary absolute top-0 left-1/2 size-0 -translate-x-1/2 border-x-[10px] border-t-[18px] border-x-transparent"
          style={{ filter: "drop-shadow(0 1px 2px rgb(0 0 0 / 0.5))" }}
        />
      </div>
      <p
        aria-hidden
        className={cn(
          "text-center font-semibold",
          phase === "landed" ? "animate-reveal-in" : "invisible",
        )}
      >
        {winner}
      </p>
    </div>
  );
}
