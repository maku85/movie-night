import { handleApi } from "@/lib/api/respond";
import { actorOf, requireGroupMemberApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { exportMyWatchlist } from "@/services/watchlist-service";

export const dynamic = "force-dynamic";

export function GET(request: Request, ctx: RouteContext<"/api/g/[slug]/watchlist/export">) {
  return handleApi(request, { mutating: false }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupMemberApi(slug);
    const file = await exportMyWatchlist(getDb(), actorOf(access));
    return Response.json(file, {
      headers: {
        "Cache-Control": "no-store",
        "Content-Disposition": 'attachment; filename="movie-night-lista.json"',
      },
    });
  });
}
