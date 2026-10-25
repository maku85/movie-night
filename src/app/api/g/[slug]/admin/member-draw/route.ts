import { handleApi, json, readJson } from "@/lib/api/respond";
import { actorOf, requireGroupAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { memberDrawSchema } from "@/lib/validation/api";
import { clearMember, drawMember } from "@/services/member-draw-service";
import { consumeRateLimit } from "@/services/rate-limit-service";

export const dynamic = "force-dynamic";

/**
 * Draws the member whose list the next evening is chosen from, leaving out the ones in
 * `excludedIds`, and announces them to the group. The answer carries the members who were on the
 * wheel, for the animation only.
 */
export function POST(request: Request, ctx: RouteContext<"/api/g/[slug]/admin/member-draw">) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    const { excludedIds } = await readJson(request, memberDrawSchema, { allowEmpty: true });
    const db = getDb();
    await consumeRateLimit(db, {
      key: `admin-action:${access.profile.id}`,
      limit: 60,
      windowSeconds: 3600,
    });
    const { member, wheel, excluded, restarted } = await drawMember(db, actorOf(access), {
      excludedIds,
    });
    return json({
      member: member.name,
      wheel: wheel.map((item) => item.name),
      winnerIndex: wheel.findIndex((item) => item.id === member.id),
      excluded: excluded.map((item) => item.name),
      restarted,
    });
  });
}

/** Removes the announced member. */
export function DELETE(request: Request, ctx: RouteContext<"/api/g/[slug]/admin/member-draw">) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `admin-action:${access.profile.id}`,
      limit: 60,
      windowSeconds: 3600,
    });
    await clearMember(db, actorOf(access));
    return json({ member: null });
  });
}
