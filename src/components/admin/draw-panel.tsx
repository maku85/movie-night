"use client";

import { useEffect, useRef, useState } from "react";
import { useFormContext } from "react-hook-form";
import { z } from "zod";
import { AdminAction, AdminInput, AdminSwitch } from "@/components/admin/admin-controls";
import { DrawReel } from "@/components/admin/draw-reel";

const MAX_DECOYS = 11;

export const drawResultSchema = z.discriminatedUnion("outcome", [
  z.object({
    outcome: z.literal("SELECTED"),
    screening: z.object({ tmdbId: z.number(), title: z.string() }),
    reel: z.array(z.object({ tmdbId: z.number(), posterPath: z.string() })).default([]),
  }),
  z.object({
    outcome: z.literal("SKIPPED"),
    reason: z.string().optional(),
    member: z.string().optional(),
    eligibleWithoutTheme: z.number().optional(),
  }),
]);

export type Stage = { title: string; winnerPath: string | null; decoys: string[] };

/** What the reel needs from a drawn screening. */
export function stageOf(
  selected: Extract<z.infer<typeof drawResultSchema>, { outcome: "SELECTED" }>,
): Stage {
  const { screening, reel } = selected;
  const { tmdbId, title } = screening;
  return {
    title,
    winnerPath: reel.find((p) => p.tmdbId === tmdbId)?.posterPath ?? null,
    decoys: reel
      .filter((p) => p.tmdbId !== tmdbId)
      .slice(0, MAX_DECOYS)
      .map((p) => p.posterPath),
  };
}

/**
 * The draw form. The server draws; once it has answered, the reel stages the result before the
 * page moves on. The form stays busy and inert until then.
 */
export function DrawPanel({
  offerAvoidRepeats = false,
  memberAnnounced = false,
  dateHint,
  members = [],
  genres = [],
}: {
  offerAvoidRepeats?: boolean;
  /** A member is announced: the movie comes from their list, so the anti-repetition is off. */
  memberAnnounced?: boolean;
  /** What happens to the date when the field is left empty. */
  dateHint?: string;
  /** Offered only when no member can be announced: the admin unticks who is away tonight. */
  members?: readonly { profileId: string; displayName: string }[];
  /** Offered only while "Serata a tema" is off: the admin picks genres to leave out tonight. */
  genres?: readonly { id: number; name: string }[];
}) {
  const [skippedGenres, setSkippedGenres] = useState<ReadonlySet<number>>(new Set());
  const [absent, setAbsent] = useState<ReadonlySet<string>>(new Set());
  const [stage, setStage] = useState<Stage | null>(null);
  const done = useRef<(() => void) | null>(null);

  function toggle(profileId: string, away: boolean) {
    setAbsent((current) => {
      const next = new Set(current);
      if (away) next.add(profileId);
      else next.delete(profileId);
      return next;
    });
  }

  function toggleGenre(id: number, skipped: boolean) {
    setSkippedGenres((current) => {
      const next = new Set(current);
      if (skipped) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function reveal(result: unknown) {
    const parsed = drawResultSchema.safeParse(result);
    if (!parsed.success) return;
    if (parsed.data.outcome === "SKIPPED") {
      if (parsed.data.reason === "NO_CANDIDATES_FOR_MEMBER") {
        return `${parsed.data.member ?? "Il partecipante estratto"} non ha proposto nessun film estraibile. Estrai un altro partecipante o aspetta che aggiunga i suoi.`;
      }
      if (parsed.data.reason === "NO_CANDIDATES_FOR_THEME") {
        const others = parsed.data.eligibleWithoutTheme ?? 0;
        return `Nessun film estraibile rispetta il tema. Senza tema ce ne sarebbero ${others}: aspetta altre proposte o togli il tema.`;
      }
      if (parsed.data.reason === "NO_CANDIDATES_FOR_PRESENT") {
        return "Nessun film estraibile è stato proposto da chi c’è. Rimetti qualcuno tra i presenti.";
      }
      if (parsed.data.reason === "NO_CANDIDATES_FOR_GENRES") {
        return "Nessun film estraibile resta fuori dai generi esclusi. Togline qualcuno.";
      }
      return "Nessun film estraibile: nessuna proposta è disponibile sui servizi del gruppo.";
    }
    const next = stageOf(parsed.data);
    await new Promise<void>((resolve) => {
      done.current = resolve;
      setStage(next);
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
          endpoint="/admin/selections/draw"
          label="Estrai un film"
          success="Film estratto"
          payload={{
            ...(absent.size > 0 ? { absentIds: [...absent] } : {}),
            ...(skippedGenres.size > 0 ? { excludedGenreIds: [...skippedGenres] } : {}),
          }}
          onSuccess={reveal}
        >
          {members.length > 1 ? (
            <fieldset className="grid gap-1.5">
              <legend className="mb-1.5 text-sm">Chi c’è stasera</legend>
              <div className="flex flex-wrap gap-2">
                {members.map((member) => (
                  <label
                    key={member.profileId}
                    className="has-focus-visible:ring-ring has-checked:border-primary has-checked:bg-primary/10 flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm has-focus-visible:ring-2"
                  >
                    <input
                      type="checkbox"
                      checked={!absent.has(member.profileId)}
                      onChange={(event) => toggle(member.profileId, !event.target.checked)}
                      className="sr-only"
                    />
                    {member.displayName}
                  </label>
                ))}
              </div>
              <p className="text-muted-foreground text-xs">
                Togli chi non c’è: i film proposti solo da loro restano fuori da questa estrazione.
              </p>
            </fieldset>
          ) : null}
          {genres.length > 0 ? (
            <fieldset className="grid gap-1.5">
              <legend className="mb-1.5 text-sm">Generi da escludere stasera</legend>
              <div className="flex flex-wrap gap-2">
                {genres.map((genre) => (
                  <label
                    key={genre.id}
                    className="has-focus-visible:ring-ring has-checked:border-destructive has-checked:bg-destructive/10 flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm has-focus-visible:ring-2"
                  >
                    <input
                      type="checkbox"
                      checked={skippedGenres.has(genre.id)}
                      onChange={(event) => toggleGenre(genre.id, event.target.checked)}
                      className="sr-only"
                    />
                    {genre.name}
                  </label>
                ))}
              </div>
              <p className="text-muted-foreground text-xs">
                I film con uno di questi generi restano fuori da questa estrazione.
              </p>
            </fieldset>
          ) : null}
          <DrawOptions offerAvoidRepeats={offerAvoidRepeats} memberAnnounced={memberAnnounced} />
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

/** The options of one draw. The anti-repetition does not apply to a movie drawn from one list. */
function DrawOptions({
  offerAvoidRepeats,
  memberAnnounced,
}: {
  offerAvoidRepeats: boolean;
  memberAnnounced: boolean;
}) {
  const { setValue } = useFormContext();
  useEffect(() => {
    if (offerAvoidRepeats) {
      setValue("avoidRepeats", !memberAnnounced);
    }
  }, [memberAnnounced, offerAvoidRepeats, setValue]);

  return offerAvoidRepeats ? (
    <AdminSwitch
      name="avoidRepeats"
      label="Evita i generi delle ultime serate"
      hint={
        memberAnnounced
          ? "Non disponibile: il film esce dalla lista del partecipante estratto."
          : "I film di altri generi diventano più probabili. Nessun film viene escluso."
      }
      defaultChecked
      disabled={memberAnnounced}
    />
  ) : null;
}
