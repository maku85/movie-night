import { handleApi, json } from "@/lib/api/respond";
import { requireGroupMemberApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { DomainError } from "@/lib/errors";
import { getTmdbClient } from "@/lib/tmdb/server";
import { tmdbIdParam } from "@/lib/validation/catalog";
import { getMovieDetail } from "@/services/catalog-service";
import { consumeRateLimit } from "@/services/rate-limit-service";

export const dynamic = "force-dynamic";

export function GET(request: Request, ctx: RouteContext<"/api/g/[slug]/movies/[tmdbId]">) {
  return handleApi(request, { mutating: false }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupMemberApi(slug);
    const parsed = tmdbIdParam.safeParse((await ctx.params).tmdbId);
    if (!parsed.success) {
      throw new DomainError("NOT_FOUND", "Movie not found");
    }
    const db = getDb();
    await consumeRateLimit(db, {
      key: `catalog:${access.profile.id}`,
      limit: 30,
      windowSeconds: 60,
    });
    const detail = await getMovieDetail(db, getTmdbClient(), {
      groupId: access.groupId,
      viewerProfileId: access.profile.id,
      tmdbId: parsed.data,
    });
    return json(detail);
  });
}
