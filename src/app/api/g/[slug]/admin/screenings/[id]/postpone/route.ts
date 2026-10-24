import { handleApi, json, readJson } from "@/lib/api/respond";
import { actorOf, requireGroupAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { postponeSchema, uuidParam } from "@/lib/validation/api";
import { consumeRateLimit } from "@/services/rate-limit-service";
import { postponeScreening } from "@/services/screening-service";

export const dynamic = "force-dynamic";

/** Moves the screening to a new date. The movie stays selected; nothing is drawn. */
export function POST(
  request: Request,
  ctx: RouteContext<"/api/g/[slug]/admin/screenings/[id]/postpone">,
) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    const screeningId = uuidParam.parse((await ctx.params).id);
    const input = await readJson(request, postponeSchema);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `screening-action:${access.profile.id}`,
      limit: 60,
      windowSeconds: 3600,
    });
    return json({ screening: await postponeScreening(db, actorOf(access), screeningId, input) });
  });
}
