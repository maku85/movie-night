import { handleApi, json, readJson } from "@/lib/api/respond";
import { actorOf, requireMemberApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getTmdbClient } from "@/lib/tmdb/server";
import { addToWatchlistSchema } from "@/lib/validation/api";
import { consumeRateLimit } from "@/services/rate-limit-service";
import { addToWatchlist, getMyWatchlist } from "@/services/watchlist-service";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handleApi(request, { mutating: false }, async () => {
    const access = await requireMemberApi();
    const items = await getMyWatchlist(getDb(), getTmdbClient(), actorOf(access));
    return json({ items });
  });
}

export function POST(request: Request) {
  return handleApi(request, { mutating: true }, async () => {
    const access = await requireMemberApi();
    const { tmdbId } = await readJson(request, addToWatchlistSchema);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `watchlist-add:${access.profile.id}`,
      limit: 60,
      windowSeconds: 60,
    });
    const result = await addToWatchlist(db, getTmdbClient(), actorOf(access), tmdbId);
    return json(result, result.created ? 201 : 200);
  });
}
