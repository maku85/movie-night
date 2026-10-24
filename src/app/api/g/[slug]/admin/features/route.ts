import { handleApi, json } from "@/lib/api/respond";
import { actorOf, requireGroupAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getFeatureStates } from "@/services/feature-service";

export const dynamic = "force-dynamic";

export function GET(request: Request, ctx: RouteContext<"/api/g/[slug]/admin/features">) {
  return handleApi(request, { mutating: false }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    return json({ features: await getFeatureStates(getDb(), actorOf(access)) });
  });
}
