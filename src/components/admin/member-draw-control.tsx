"use client";

import { useRef, useState } from "react";
import { z } from "zod";
import { AdminAction } from "@/components/admin/admin-controls";
import { GenreWheelSpin } from "@/components/admin/genre-wheel-spin";

const resultSchema = z.object({
  member: z.string(),
  wheel: z.array(z.string()),
  winnerIndex: z.number(),
  excluded: z.array(z.string()).default([]),
  restarted: z.boolean().default(false),
});

type Stage = { wheel: string[]; winnerIndex: number };

/**
 * Draws the member of the next evening. Everyone is in the draw unless the admin unticks them;
 * the server draws and announces, the wheel only stages the answer before the page moves on.
 */
export function MemberDrawControl({
  members,
  announced,
}: {
  members: readonly { profileId: string; displayName: string }[];
  /** Whether a member is already announced. */
  announced: boolean;
}) {
  const [out, setOut] = useState<ReadonlySet<string>>(new Set());
  const [stage, setStage] = useState<Stage | null>(null);
  const done = useRef<(() => void) | null>(null);

  function toggle(profileId: string, taken: boolean) {
    setOut((current) => {
      const next = new Set(current);
      if (taken) next.add(profileId);
      else next.delete(profileId);
      return next;
    });
  }

  async function reveal(result: unknown) {
    const parsed = resultSchema.safeParse(result);
    if (!parsed.success) return;
    const { member, wheel, winnerIndex, restarted } = parsed.data;
    if (wheel[winnerIndex] !== undefined) {
      await new Promise<void>((resolve) => {
        done.current = resolve;
        setStage({ wheel, winnerIndex });
      });
    }
    setStage(null);
    return `Tocca a «${member}».${restarted ? " Nuovo giro: erano già usciti tutti." : ""}`;
  }

  return (
    <div className="space-y-4">
      {stage ? (
        <GenreWheelSpin
          labels={stage.wheel}
          winnerIndex={stage.winnerIndex}
          subject="partecipante"
          onFinished={() => done.current?.()}
        />
      ) : null}
      <div inert={stage !== null} className="space-y-4">
        <fieldset className="grid gap-1.5">
          <legend className="mb-1.5 text-sm">Chi partecipa all’estrazione</legend>
          <div className="flex flex-wrap gap-2">
            {members.map((member) => {
              const taken = out.has(member.profileId);
              return (
                <label
                  key={member.profileId}
                  className="has-focus-visible:ring-ring has-checked:border-primary has-checked:bg-primary/10 flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm has-focus-visible:ring-2"
                >
                  <input
                    type="checkbox"
                    checked={!taken}
                    onChange={(event) => toggle(member.profileId, !event.target.checked)}
                    className="sr-only"
                  />
                  {member.displayName}
                </label>
              );
            })}
          </div>
          <p className="text-muted-foreground text-xs">
            Togli chi non c’è: non può uscire e non perde il suo turno.
          </p>
        </fieldset>
        <AdminAction
          endpoint="/admin/member-draw"
          payload={{ excludedIds: [...out] }}
          label={announced ? "Estrai un altro partecipante" : "Estrai il partecipante"}
          success="Partecipante estratto"
          onSuccess={reveal}
          confirmText={
            announced
              ? "Il nuovo partecipante sostituisce quello annunciato e viene mostrato a tutto il gruppo."
              : undefined
          }
        />
        {announced ? (
          <AdminAction
            endpoint="/admin/member-draw"
            method="DELETE"
            label="Togli il partecipante annunciato"
            variant="outline"
            success="Partecipante tolto"
          />
        ) : null}
      </div>
    </div>
  );
}
