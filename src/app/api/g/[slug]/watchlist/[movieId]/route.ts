import { handleApi, json } from "@/lib/api/respond";
import { actorOf, requireGroupMemberApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { uuidParam } from "@/lib/validation/api";
import { removeFromWatchlist } from "@/services/watchlist-service";

export const dynamic = "force-dynamic";

/** Removes the caller's own proposal. The URL names a movie, never another member's entry. */
export function DELETE(request: Request, ctx: RouteContext<"/api/g/[slug]/watchlist/[movieId]">) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupMemberApi(slug);
    const movieId = uuidParam.parse((await ctx.params).movieId);
    return json(await removeFromWatchlist(getDb(), actorOf(access), movieId));
  });
}
