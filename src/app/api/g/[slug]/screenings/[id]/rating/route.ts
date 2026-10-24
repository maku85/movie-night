import { handleApi, json, readJson } from "@/lib/api/respond";
import { actorOf, requireGroupMemberApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { ratingSchema, uuidParam } from "@/lib/validation/api";
import { consumeRateLimit } from "@/services/rate-limit-service";
import { getRatings, setRating } from "@/services/ratings-service";

export const dynamic = "force-dynamic";

export function GET(request: Request, ctx: RouteContext<"/api/g/[slug]/screenings/[id]/rating">) {
  return handleApi(request, { mutating: false }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupMemberApi(slug);
    const screeningId = uuidParam.parse((await ctx.params).id);
    const ratings = await getRatings(getDb(), actorOf(access), [screeningId]);
    return json({ ratings: ratings.get(screeningId) });
  });
}

/** The signed-in member's own vote; there is no way to vote for someone else. */
export function PUT(request: Request, ctx: RouteContext<"/api/g/[slug]/screenings/[id]/rating">) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupMemberApi(slug);
    const screeningId = uuidParam.parse((await ctx.params).id);
    const input = await readJson(request, ratingSchema);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `rating:${access.profile.id}`,
      limit: 30,
      windowSeconds: 60,
    });
    return json({ rating: await setRating(db, actorOf(access), screeningId, input) });
  });
}
