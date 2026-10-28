"use client";

import { useRef, useState } from "react";
import { AdminAction } from "@/components/admin/admin-controls";
import { DrawReel } from "@/components/admin/draw-reel";
import { drawResultSchema, type Stage, stageOf } from "./draw-panel";

/**
 * "Not this one": draws another movie in place of the one on screen, keeping the evening's
 * date and theme. The server does it all; the reel stages the new movie before the page moves on.
 */
export function RedrawPanel({ screeningId }: { screeningId: string }) {
  const [stage, setStage] = useState<Stage | null>(null);
  const done = useRef<(() => void) | null>(null);

  async function reveal(result: unknown): Promise<string | undefined> {
    const parsed = drawResultSchema.safeParse(result);
    if (!parsed.success || parsed.data.outcome !== "SELECTED") return undefined;
    const next = stageOf(parsed.data);
    await new Promise<void>((resolve) => {
      done.current = resolve;
      setStage(next);
    });
    return undefined;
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
          endpoint={`/admin/screenings/${screeningId}/redraw`}
          label="Estrai un altro film"
          success="Nuovo film estratto"
          confirmText="Il film attuale viene annullato e ne esce un altro, tra quelli proposti, con le stesse scelte della prima estrazione (presenti, generi esclusi, durata massima). Quello attuale (e quelli già scartati) non può uscire di nuovo in questa serata."
          variant="outline"
          onSuccess={reveal}
        />
      </div>
    </div>
  );
}
