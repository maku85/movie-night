"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { actorOf, requireGroupMember } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { userMessage } from "@/lib/errors";
import type { SurpriseOrder } from "@/lib/swipe-order";
import { getTmdbClient } from "@/lib/tmdb/server";
import { addToWatchlistSchema, uuidParam } from "@/lib/validation/api";
import { type DeckFilters, deckFiltersSchema, surpriseOrderSchema } from "@/lib/validation/catalog";
import { consumeRateLimit } from "@/services/rate-limit-service";
import {
  dismissMovie,
  getSwipeDeck,
  likeMovie,
  restoreDismissed,
  type SwipeDeck,
} from "@/services/swipe-service";

const pageSchema = z.int().min(1).max(250);

export async function likeAction(slug: string, tmdbId: number): Promise<ActionResult> {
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
    await likeMovie(db, getTmdbClient(), actorOf(access), parsed.data.tmdbId);
  } catch (error) {
    return { error: userMessage(error) };
  }
  return undefined;
}

export async function dismissAction(slug: string, movieId: string): Promise<ActionResult> {
  const access = await requireGroupMember(slug);
  const parsed = uuidParam.safeParse(movieId);
  if (!parsed.success) {
    return { error: "Film non valido." };
  }
  try {
    const db = getDb();
    await consumeRateLimit(db, {
      key: `swipe-dismiss:${access.profile.id}`,
      limit: 120,
      windowSeconds: 60,
    });
    await dismissMovie(db, actorOf(access), parsed.data);
  } catch (error) {
    return { error: userMessage(error) };
  }
  return undefined;
}

export async function restoreAction(slug: string, movieId: string): Promise<ActionResult> {
  const access = await requireGroupMember(slug);
  const parsed = uuidParam.safeParse(movieId);
  if (!parsed.success) {
    return { error: "Film non valido." };
  }
  try {
    await restoreDismissed(getDb(), actorOf(access), parsed.data);
  } catch (error) {
    return { error: userMessage(error) };
  }
  refresh();
  return undefined;
}

export async function loadDeckAction(
  slug: string,
  page: number,
  filters: DeckFilters = {},
  order?: SurpriseOrder,
): Promise<{ error: string } | SwipeDeck> {
  const access = await requireGroupMember(slug);
  const parsed = pageSchema.safeParse(page);
  const parsedFilters = deckFiltersSchema.safeParse(filters);
  const parsedOrder = order === undefined ? undefined : surpriseOrderSchema.safeParse(order);
  if (!parsed.success || !parsedFilters.success || parsedOrder?.success === false) {
    return { error: "Pagina non valida." };
  }
  try {
    const db = getDb();
    // Each request can ask TMDB for dozens of availabilities: keep the pace of a person swiping.
    await consumeRateLimit(db, {
      key: `swipe-deck:${access.profile.id}`,
      limit: 30,
      windowSeconds: 60,
    });
    return await getSwipeDeck(db, getTmdbClient(), actorOf(access), {
      page: parsed.data,
      filters: parsedFilters.data,
      order: parsedOrder?.data,
    });
  } catch (error) {
    return { error: userMessage(error) };
  }
}
