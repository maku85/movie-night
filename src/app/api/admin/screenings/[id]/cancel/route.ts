import { handleApi, json, readJson } from "@/lib/api/respond";
import { actorOf, requireAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { cancelSchema, uuidParam } from "@/lib/validation/api";
import { consumeRateLimit } from "@/services/rate-limit-service";
import { cancelScreening } from "@/services/screening-service";

export const dynamic = "force-dynamic";

/** Calls the selection off. Needs `{ "confirm": true, "reason": "..." }`; draws nothing new. */
export function POST(request: Request, ctx: RouteContext<"/api/admin/screenings/[id]/cancel">) {
  return handleApi(request, { mutating: true }, async () => {
    const access = await requireAdminApi();
    const screeningId = uuidParam.parse((await ctx.params).id);
    const { reason } = await readJson(request, cancelSchema);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `screening-action:${access.profile.id}`,
      limit: 60,
      windowSeconds: 3600,
    });
    return json({ screening: await cancelScreening(db, actorOf(access), screeningId, { reason }) });
  });
}
