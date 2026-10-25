import { handleApi, json } from "@/lib/api/respond";
import { requireGroupMemberApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getTmdbClient } from "@/lib/tmdb/server";
import { parseCatalogQuery } from "@/lib/validation/catalog";
import { browseCatalog } from "@/services/catalog-service";
import { consumeRateLimit } from "@/services/rate-limit-service";

export const dynamic = "force-dynamic";

export function GET(request: Request, ctx: RouteContext<"/api/g/[slug]/movies/search">) {
  return handleApi(request, { mutating: false }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupMemberApi(slug);
    const query = parseCatalogQuery(Object.fromEntries(new URL(request.url).searchParams));
    const db = getDb();
    await consumeRateLimit(db, {
      key: `catalog:${access.profile.id}`,
      limit: 30,
      windowSeconds: 60,
    });
    const page = await browseCatalog(db, getTmdbClient(), {
      groupId: access.groupId,
      viewerProfileId: access.profile.id,
      query: query.q,
      page: query.page,
      genreId: query.genre,
      year: query.year,
      sort: query.sort,
      minRating: query.minRating,
      maxRuntimeMinutes: query.maxRuntime,
      language: query.language,
    });
    return json(page);
  });
}
