"use client";

import { useEffect, useRef, useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { z } from "zod";
import { AdminAction, AdminInput, AdminSwitch } from "@/components/admin/admin-controls";
import { DrawReel } from "@/components/admin/draw-reel";
import { GenreWheelSpin } from "@/components/admin/genre-wheel-spin";

const MAX_DECOYS = 11;

const drawResultSchema = z.discriminatedUnion("outcome", [
  z.object({
    outcome: z.literal("SELECTED"),
    screening: z.object({ tmdbId: z.number(), title: z.string() }),
    genre: z.string().optional(),
    genres: z.array(z.string()).optional(),
    member: z.string().optional(),
    reel: z.array(z.object({ tmdbId: z.number(), posterPath: z.string() })).default([]),
  }),
  z.object({
    outcome: z.literal("SKIPPED"),
    reason: z.string().optional(),
    eligibleWithoutTheme: z.number().optional(),
  }),
]);

type Stage = {
  title: string;
  winnerPath: string | null;
  decoys: string[];
  /** The genre wheel turns first when the draw used it. */
  wheel: { genres: string[]; winner: string } | null;
};

/**
 * The draw form. The server draws; once it has answered, the reel stages the result before the
 * page moves on. The form stays busy and inert until then.
 */
export function DrawPanel({
  offerAvoidRepeats = false,
  offerGenreWheel = false,
  offerMemberDraw = false,
  themeIsGenre = false,
  dateHint,
}: {
  offerAvoidRepeats?: boolean;
  offerGenreWheel?: boolean;
  offerMemberDraw?: boolean;
  /** The announced theme already names a genre, so the wheel has nothing left to decide. */
  themeIsGenre?: boolean;
  /** What happens to the date when the field is left empty. */
  dateHint?: string;
}) {
  const [stage, setStage] = useState<Stage | null>(null);
  const [wheelDone, setWheelDone] = useState(true);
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
    const { screening, reel, genre, genres, member } = parsed.data;
    const { tmdbId, title } = screening;
    const winnerPath = reel.find((p) => p.tmdbId === tmdbId)?.posterPath ?? null;
    const decoys = reel
      .filter((p) => p.tmdbId !== tmdbId)
      .slice(0, MAX_DECOYS)
      .map((p) => p.posterPath);
    await new Promise<void>((resolve) => {
      done.current = resolve;
      const wheel = genre && genres?.includes(genre) ? { genres, winner: genre } : null;
      setWheelDone(wheel === null);
      setStage({ title, winnerPath, decoys, wheel });
    });
    if (member) {
      return `Estrazione del partecipante: è uscito «${member}»`;
    }
    return genre ? `Ruota dei generi: è uscito «${genre}»` : undefined;
  }

  return (
    <div className="space-y-4">
      {stage?.wheel && !wheelDone ? (
        <GenreWheelSpin
          genres={stage.wheel.genres}
          winner={stage.wheel.winner}
          onFinished={() => setWheelDone(true)}
        />
      ) : stage ? (
        <DrawReel
          decoys={stage.decoys}
          winner={{ title: stage.title, posterPath: stage.winnerPath }}
          onFinished={() => done.current?.()}
        />
      ) : null}
      <div inert={stage !== null}>
        <AdminAction
          endpoint="/admin/selections/draw"
          label="Estrai un film"
          success="Film estratto"
          payload={{}}
          onSuccess={reveal}
        >
          <DrawOptions
            offerAvoidRepeats={offerAvoidRepeats}
            offerGenreWheel={offerGenreWheel}
            offerMemberDraw={offerMemberDraw}
            themeIsGenre={themeIsGenre}
          />
          <AdminInput
            name="scheduledFor"
            label="Data e ora (facoltative)"
            type="datetime-local"
            hint={dateHint}
          />
        </AdminAction>
      </div>
    </div>
  );
}

/**
 * The options of one draw. The genre wheel, the member draw and the anti-repetition are three
 * ways of drawing that exclude each other: turning one on switches the others off and locks
 * them, and the server refuses the combinations anyway.
 */
function DrawOptions({
  offerAvoidRepeats,
  offerGenreWheel,
  offerMemberDraw,
  themeIsGenre,
}: {
  offerAvoidRepeats: boolean;
  offerGenreWheel: boolean;
  offerMemberDraw: boolean;
  themeIsGenre: boolean;
}) {
  const { control, setValue } = useFormContext();
  const wheel = Boolean(useWatch({ control, name: "genreWheel" }));
  const member = Boolean(useWatch({ control, name: "memberDraw" }));
  const other = wheel || member;
  useEffect(() => {
    if (offerAvoidRepeats) {
      setValue("avoidRepeats", !other);
    }
  }, [other, offerAvoidRepeats, setValue]);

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
          disabled={themeIsGenre || member}
        />
      ) : null}
      {offerMemberDraw ? (
        <AdminSwitch
          name="memberDraw"
          label="Estrazione di un partecipante"
          hint={
            wheel
              ? "Non disponibile con la ruota dei generi."
              : "Prima esce una persona, poi uno dei film che ha proposto. Chi è già uscito aspetta che escano gli altri."
          }
          defaultChecked={false}
          disabled={wheel}
        />
      ) : null}
      {offerAvoidRepeats ? (
        <AdminSwitch
          name="avoidRepeats"
          label="Evita i generi delle ultime serate"
          hint={
            other
              ? "Non disponibile con la ruota dei generi o l’estrazione di un partecipante."
              : "I film di altri generi diventano più probabili. Nessun film viene escluso."
          }
          defaultChecked
          disabled={other}
        />
      ) : null}
    </>
  );
}
