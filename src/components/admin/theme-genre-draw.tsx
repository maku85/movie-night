"use client";

import { useRef, useState } from "react";
import { z } from "zod";
import { AdminAction } from "@/components/admin/admin-controls";
import { GenreWheelSpin } from "@/components/admin/genre-wheel-spin";

const resultSchema = z.object({
  genre: z.string(),
  genres: z.array(z.string()),
  excluded: z.array(z.string()).default([]),
});

type Stage = { genres: string[]; winnerIndex: number };

/**
 * Draws the genre of the next themed evening. The server draws and announces it; the wheel only
 * stages the answer before the page moves on, and the button stays busy until it stops.
 */
export function ThemeGenreDraw({ current }: { current: boolean }) {
  const [stage, setStage] = useState<Stage | null>(null);
  const done = useRef<(() => void) | null>(null);

  async function reveal(result: unknown) {
    const parsed = resultSchema.safeParse(result);
    if (!parsed.success) return;
    const { genre, genres, excluded } = parsed.data;
    const winnerIndex = genres.indexOf(genre);
    if (winnerIndex >= 0) {
      await new Promise<void>((resolve) => {
        done.current = resolve;
        setStage({ genres, winnerIndex });
      });
    }
    setStage(null);
    const skipped =
      excluded.length > 0 ? ` Esclusi perché usciti da poco: ${excluded.join(", ")}.` : "";
    return `Genere della prossima serata: «${genre}».${skipped}`;
  }

  return (
    <div className="space-y-4">
      {stage ? (
        <GenreWheelSpin
          labels={stage.genres}
          winnerIndex={stage.winnerIndex}
          onFinished={() => done.current?.()}
        />
      ) : null}
      <div inert={stage !== null}>
        <AdminAction
          endpoint="/admin/theme/genre"
          label={current ? "Estrai un altro genere" : "Estrai il genere della serata"}
          success="Genere estratto"
          onSuccess={reveal}
          confirmText={
            current
              ? "Il genere estratto sostituisce il tema annunciato e viene mostrato a tutto il gruppo."
              : undefined
          }
        />
      </div>
    </div>
  );
}
