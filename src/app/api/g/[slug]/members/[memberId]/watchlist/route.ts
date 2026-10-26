import { handleApi, json } from "@/lib/api/respond";
import { actorOf, requireGroupMemberApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getTmdbClient } from "@/lib/tmdb/server";
import { uuidParam } from "@/lib/validation/api";
import { getMemberWatchlist } from "@/services/watchlist-service";

export const dynamic = "force-dynamic";

/** Any member can read another member's proposals (only an admin if they are anonymous); `memberId` is the member's profile id. */
export function GET(
  request: Request,
  ctx: RouteContext<"/api/g/[slug]/members/[memberId]/watchlist">,
) {
  return handleApi(request, { mutating: false }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupMemberApi(slug);
    const memberProfileId = uuidParam.parse((await ctx.params).memberId);
    return json(
      await getMemberWatchlist(getDb(), getTmdbClient(), actorOf(access), memberProfileId),
    );
  });
}
