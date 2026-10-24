"use server";

import { refresh } from "next/cache";
import type { ActionResult } from "@/lib/action-result";
import { actorOf, requireGroupMember } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { userMessage } from "@/lib/errors";
import { ratingSchema, uuidParam } from "@/lib/validation/api";
import { consumeRateLimit } from "@/services/rate-limit-service";
import { setRating } from "@/services/ratings-service";

export async function setRatingAction(
  slug: string,
  screeningId: string,
  score: number,
  comment: string,
): Promise<ActionResult> {
  const access = await requireGroupMember(slug);
  const id = uuidParam.safeParse(screeningId);
  const input = ratingSchema.safeParse({ score, comment });
  if (!id.success || !input.success) {
    return {
      error: input.success
        ? "Voto non valido."
        : (input.error.issues[0]?.message ?? "Voto non valido."),
    };
  }
  try {
    const db = getDb();
    await consumeRateLimit(db, {
      key: `rating:${access.profile.id}`,
      limit: 30,
      windowSeconds: 60,
    });
    await setRating(db, actorOf(access), id.data, input.data);
  } catch (error) {
    return { error: userMessage(error) };
  }
  refresh();
  return undefined;
}
