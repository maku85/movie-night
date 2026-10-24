import { handleApi, json, readJson } from "@/lib/api/respond";
import { actorOf, requireGroupAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { uuidParam, watchedSchema } from "@/lib/validation/api";
import { consumeRateLimit } from "@/services/rate-limit-service";
import { markScreeningWatched } from "@/services/screening-service";

export const dynamic = "force-dynamic";

/** The group watched the movie: the screening becomes history and the movie is never drawn again. */
export function POST(
  request: Request,
  ctx: RouteContext<"/api/g/[slug]/admin/screenings/[id]/watched">,
) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    const screeningId = uuidParam.parse((await ctx.params).id);
    const input = await readJson(request, watchedSchema, { allowEmpty: true });
    const db = getDb();
    await consumeRateLimit(db, {
      key: `screening-action:${access.profile.id}`,
      limit: 60,
      windowSeconds: 3600,
    });
    return json({ screening: await markScreeningWatched(db, actorOf(access), screeningId, input) });
  });
}
