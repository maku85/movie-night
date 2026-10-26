import { handleApi, json, readJson } from "@/lib/api/respond";
import { actorOf, requireGroupAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getTmdbClient } from "@/lib/tmdb/server";
import { redrawSchema, uuidParam } from "@/lib/validation/api";
import { consumeRateLimit } from "@/services/rate-limit-service";
import { redrawMovie } from "@/services/selection-service";

export const dynamic = "force-dynamic";

/**
 * The movie that came out is not liked: cancels this screening and draws another one in its
 * place, leaving out the movies already turned down. 201 with the new screening; 409
 * `NO_OTHER_MOVIE` (and nothing changes) when there is nothing else to draw.
 */
export function POST(
  request: Request,
  ctx: RouteContext<"/api/g/[slug]/admin/screenings/[id]/redraw">,
) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    const screeningId = uuidParam.parse((await ctx.params).id);
    await readJson(request, redrawSchema, { allowEmpty: true });
    const db = getDb();
    await consumeRateLimit(db, {
      key: `selection:${access.profile.id}`,
      limit: 20,
      windowSeconds: 3600,
    });
    return json(await redrawMovie(db, getTmdbClient(), actorOf(access), screeningId), 201);
  });
}
