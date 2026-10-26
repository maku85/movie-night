import { handleApi, json } from "@/lib/api/respond";
import { actorOf, requireGroupMemberApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { uuidParam } from "@/lib/validation/api";
import { getMemberProfile } from "@/services/stats-service";

export const dynamic = "force-dynamic";

/** A member's profile; the numbers of their list are `null` when proposals are anonymous. */
export function GET(request: Request, ctx: RouteContext<"/api/g/[slug]/members/[memberId]">) {
  return handleApi(request, { mutating: false }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupMemberApi(slug);
    const memberProfileId = uuidParam.parse((await ctx.params).memberId);
    return json(await getMemberProfile(getDb(), actorOf(access), memberProfileId));
  });
}
