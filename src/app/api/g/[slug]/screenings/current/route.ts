import { handleApi, json } from "@/lib/api/respond";
import { actorOf, requireGroupMemberApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getCurrentScreening } from "@/services/screening-service";

export const dynamic = "force-dynamic";

/** The movie of the week, or `{ "screening": null }`. */
export function GET(request: Request, ctx: RouteContext<"/api/g/[slug]/screenings/current">) {
  return handleApi(request, { mutating: false }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupMemberApi(slug);
    return json({ screening: await getCurrentScreening(getDb(), actorOf(access)) });
  });
}
