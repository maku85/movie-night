import { handleApi, json } from "@/lib/api/respond";
import { actorOf, requireGroupAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { listSelectionHistory } from "@/services/selection-service";

export const dynamic = "force-dynamic";

/** Every attempt to select a movie, newest first, including the ones that selected nothing. */
export function GET(request: Request, ctx: RouteContext<"/api/g/[slug]/admin/selections">) {
  return handleApi(request, { mutating: false }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    return json({ runs: await listSelectionHistory(getDb(), actorOf(access)) });
  });
}
