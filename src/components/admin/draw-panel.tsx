"use client";

import { useRef, useState } from "react";
import { z } from "zod";
import { AdminAction, AdminInput, AdminSwitch } from "@/components/admin/admin-controls";
import { DrawReel } from "@/components/admin/draw-reel";

const MAX_DECOYS = 11;

const drawResultSchema = z.discriminatedUnion("outcome", [
  z.object({
    outcome: z.literal("SELECTED"),
    screening: z.object({ tmdbId: z.number(), title: z.string() }),
    reel: z.array(z.object({ tmdbId: z.number(), posterPath: z.string() })).default([]),
  }),
  z.object({
    outcome: z.literal("SKIPPED"),
    reason: z.string().optional(),
    eligibleWithoutTheme: z.number().optional(),
  }),
]);

type Stage = { title: string; winnerPath: string | null; decoys: string[] };

/**
 * The draw form. The server draws; once it has answered, the reel stages the result before the
 * page moves on. The form stays busy and inert until then.
 */
export function DrawPanel({ offerAvoidRepeats = false }: { offerAvoidRepeats?: boolean }) {
  const [stage, setStage] = useState<Stage | null>(null);
  const done = useRef<(() => void) | null>(null);

  async function reveal(result: unknown) {
    const parsed = drawResultSchema.safeParse(result);
    if (!parsed.success) return;
    if (parsed.data.outcome === "SKIPPED") {
      if (parsed.data.reason === "NO_CANDIDATES_FOR_THEME") {
        const others = parsed.data.eligibleWithoutTheme ?? 0;
        return `Nessun film estraibile rispetta il tema. Senza tema ce ne sarebbero ${others}: aspetta altre proposte o togli il tema.`;
      }
      return "Nessun film estraibile: nessuna proposta è disponibile sui servizi del gruppo.";
    }
    const { screening, reel } = parsed.data;
    const { tmdbId, title } = screening;
    const winnerPath = reel.find((p) => p.tmdbId === tmdbId)?.posterPath ?? null;
    const decoys = reel
      .filter((p) => p.tmdbId !== tmdbId)
      .slice(0, MAX_DECOYS)
      .map((p) => p.posterPath);
    await new Promise<void>((resolve) => {
      done.current = resolve;
      setStage({ title, winnerPath, decoys });
    });
  }

  return (
    <div className="space-y-4">
      {stage ? (
        <DrawReel
          decoys={stage.decoys}
          winner={{ title: stage.title, posterPath: stage.winnerPath }}
          onFinished={() => done.current?.()}
        />
      ) : null}
      <div inert={stage !== null}>
        <AdminAction
          endpoint="/api/admin/selections/draw"
          label="Estrai un film"
          success="Film estratto"
          payload={{}}
          onSuccess={reveal}
        >
          {offerAvoidRepeats ? (
            <AdminSwitch
              name="avoidRepeats"
              label="Evita i generi delle ultime serate"
              hint="I film di altri generi diventano più probabili. Nessun film viene escluso."
              defaultChecked
            />
          ) : null}
          <AdminInput name="scheduledFor" label="Data e ora (facoltative)" type="datetime-local" />
        </AdminAction>
      </div>
    </div>
  );
}
