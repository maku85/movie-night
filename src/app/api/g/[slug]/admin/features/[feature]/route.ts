import { handleApi, json, readJson } from "@/lib/api/respond";
import { actorOf, requireGroupAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { featureParamSchema, setFeatureSchema } from "@/lib/validation/features";
import { setFeature } from "@/services/feature-service";
import { consumeRateLimit } from "@/services/rate-limit-service";

export const dynamic = "force-dynamic";

/** Turns one feature on or off, or changes its options. Only the fields given are touched. */
export function PATCH(
  request: Request,
  ctx: RouteContext<"/api/g/[slug]/admin/features/[feature]">,
) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    const feature = featureParamSchema.parse((await ctx.params).feature);
    const change = await readJson(request, setFeatureSchema);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `admin-action:${access.profile.id}`,
      limit: 60,
      windowSeconds: 3600,
    });
    return json({ feature: await setFeature(db, actorOf(access), feature, change) });
  });
}
