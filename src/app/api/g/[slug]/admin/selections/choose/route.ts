import { handleApi, json, readJson } from "@/lib/api/respond";
import { actorOf, requireGroupAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getTmdbClient } from "@/lib/tmdb/server";
import { chooseSchema } from "@/lib/validation/api";
import { consumeRateLimit } from "@/services/rate-limit-service";
import { chooseMovie } from "@/services/selection-service";

export const dynamic = "force-dynamic";

/** Selects a specific movie, whatever the group's method. It must be eligible. */
export function POST(request: Request, ctx: RouteContext<"/api/g/[slug]/admin/selections/choose">) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    const input = await readJson(request, chooseSchema);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `selection:${access.profile.id}`,
      limit: 20,
      windowSeconds: 3600,
    });
    const result = await chooseMovie(db, getTmdbClient(), actorOf(access), input);
    return json(result, 201);
  });
}
