import { handleApi, json, readJson } from "@/lib/api/respond";
import { actorOf, requireGroupMemberApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getTmdbClient } from "@/lib/tmdb/server";
import { importBatchSchema } from "@/lib/validation/watchlist-file";
import { consumeRateLimit } from "@/services/rate-limit-service";
import { importWatchlist } from "@/services/watchlist-service";

export const dynamic = "force-dynamic";

export function POST(request: Request, ctx: RouteContext<"/api/g/[slug]/watchlist/import">) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupMemberApi(slug);
    const { tmdbIds } = await readJson(request, importBatchSchema);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `watchlist-import:${access.profile.id}`,
      limit: 30,
      windowSeconds: 60 * 60,
    });
    const results = await importWatchlist(db, getTmdbClient(), actorOf(access), tmdbIds);
    return json({ results });
  });
}
