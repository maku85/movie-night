"use server";

import { refresh } from "next/cache";
import type { ActionResult } from "@/lib/action-result";
import { actorOf, requireGroupMember } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { userMessage } from "@/lib/errors";
import { getTmdbClient } from "@/lib/tmdb/server";
import { addToWatchlistSchema, uuidParam } from "@/lib/validation/api";
import { consumeRateLimit } from "@/services/rate-limit-service";
import { addToWatchlist, removeFromWatchlist } from "@/services/watchlist-service";

export async function addToWatchlistAction(slug: string, tmdbId: number): Promise<ActionResult> {
  const access = await requireGroupMember(slug);
  const parsed = addToWatchlistSchema.safeParse({ tmdbId });
  if (!parsed.success) {
    return { error: "Film non valido." };
  }
  try {
    const db = getDb();
    await consumeRateLimit(db, {
      key: `watchlist-add:${access.profile.id}`,
      limit: 60,
      windowSeconds: 60,
    });
    await addToWatchlist(db, getTmdbClient(), actorOf(access), parsed.data.tmdbId);
  } catch (error) {
    return { error: userMessage(error) };
  }
  refresh();
  return undefined;
}

export async function removeFromWatchlistAction(
  slug: string,
  movieId: string,
): Promise<ActionResult> {
  const access = await requireGroupMember(slug);
  const parsed = uuidParam.safeParse(movieId);
  if (!parsed.success) {
    return { error: "Film non valido." };
  }
  try {
    await removeFromWatchlist(getDb(), actorOf(access), parsed.data);
  } catch (error) {
    return { error: userMessage(error) };
  }
  refresh();
  return undefined;
}
