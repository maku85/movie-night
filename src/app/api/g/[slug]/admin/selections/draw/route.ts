import { handleApi, json, readJson } from "@/lib/api/respond";
import { actorOf, requireGroupAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getTmdbClient } from "@/lib/tmdb/server";
import { drawSchema } from "@/lib/validation/api";
import { consumeRateLimit } from "@/services/rate-limit-service";
import { drawMovie } from "@/services/selection-service";

export const dynamic = "force-dynamic";

/**
 * Draws the movie of the week with the group's method. 201 with the new screening; 200 when
 * there was nothing to draw; 409 with the current screening if there already is one.
 */
export function POST(request: Request, ctx: RouteContext<"/api/g/[slug]/admin/selections/draw">) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    const input = await readJson(request, drawSchema, { allowEmpty: true });
    const db = getDb();
    await consumeRateLimit(db, {
      key: `selection:${access.profile.id}`,
      limit: 20,
      windowSeconds: 3600,
    });
    const result = await drawMovie(db, getTmdbClient(), actorOf(access), input);
    return json(result, result.outcome === "SELECTED" ? 201 : 200);
  });
}
