"use client";

import { useEffect, useRef, useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { z } from "zod";
import { AdminAction, AdminInput, AdminSwitch } from "@/components/admin/admin-controls";
import { DrawReel } from "@/components/admin/draw-reel";

const MAX_DECOYS = 11;

const drawResultSchema = z.discriminatedUnion("outcome", [
  z.object({
    outcome: z.literal("SELECTED"),
    screening: z.object({ tmdbId: z.number(), title: z.string() }),
    genre: z.string().optional(),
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
export function DrawPanel({
  offerAvoidRepeats = false,
  offerGenreWheel = false,
  themeIsGenre = false,
}: {
  offerAvoidRepeats?: boolean;
  offerGenreWheel?: boolean;
  /** The announced theme already names a genre, so the wheel has nothing left to decide. */
  themeIsGenre?: boolean;
}) {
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
      if (parsed.data.reason === "NO_GENRES_FOR_WHEEL") {
        return "La ruota non ha generi: i film estraibili non ne hanno nessuno. Estrai senza ruota.";
      }
      return "Nessun film estraibile: nessuna proposta è disponibile sui servizi del gruppo.";
    }
    const { screening, reel, genre } = parsed.data;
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
    return genre ? `Ruota dei generi: è uscito «${genre}»` : undefined;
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
          <DrawOptions
            offerAvoidRepeats={offerAvoidRepeats}
            offerGenreWheel={offerGenreWheel}
            themeIsGenre={themeIsGenre}
          />
          <AdminInput name="scheduledFor" label="Data e ora (facoltative)" type="datetime-local" />
        </AdminAction>
      </div>
    </div>
  );
}

/**
 * The options of one draw. The genre wheel and the anti-repetition cannot be combined: turning
 * the wheel on switches the anti-repetition off and locks it, and the server refuses both anyway.
 */
function DrawOptions({
  offerAvoidRepeats,
  offerGenreWheel,
  themeIsGenre,
}: {
  offerAvoidRepeats: boolean;
  offerGenreWheel: boolean;
  themeIsGenre: boolean;
}) {
  const { control, setValue } = useFormContext();
  const wheel = Boolean(useWatch({ control, name: "genreWheel" }));
  useEffect(() => {
    if (offerAvoidRepeats) {
      setValue("avoidRepeats", !wheel);
    }
  }, [wheel, offerAvoidRepeats, setValue]);

  return (
    <>
      {offerGenreWheel ? (
        <AdminSwitch
          name="genreWheel"
          label="Ruota dei generi"
          hint={
            themeIsGenre
              ? "Non disponibile: il tema della serata è già un genere."
              : "Prima esce un genere, poi un film di quel genere. Ogni genere ha la stessa probabilità."
          }
          defaultChecked={false}
          disabled={themeIsGenre}
        />
      ) : null}
      {offerAvoidRepeats ? (
        <AdminSwitch
          name="avoidRepeats"
          label="Evita i generi delle ultime serate"
          hint={
            wheel
              ? "Non disponibile con la ruota dei generi."
              : "I film di altri generi diventano più probabili. Nessun film viene escluso."
          }
          defaultChecked
          disabled={wheel}
        />
      ) : null}
    </>
  );
}
