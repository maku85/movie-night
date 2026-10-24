import { handleApi, json, readJson } from "@/lib/api/respond";
import { actorOf, requireGroupAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { changeRoleSchema, uuidParam } from "@/lib/validation/api";
import { changeMemberRole, removeMember } from "@/services/membership-service";
import { consumeRateLimit } from "@/services/rate-limit-service";

export const dynamic = "force-dynamic";

export function PATCH(request: Request, ctx: RouteContext<"/api/g/[slug]/admin/members/[id]">) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    const membershipId = uuidParam.parse((await ctx.params).id);
    const { role } = await readJson(request, changeRoleSchema);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `admin-action:${access.profile.id}`,
      limit: 60,
      windowSeconds: 3600,
    });
    await changeMemberRole(db, actorOf(access), { membershipId, role });
    return json({ ok: true });
  });
}

export function DELETE(request: Request, ctx: RouteContext<"/api/g/[slug]/admin/members/[id]">) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    const membershipId = uuidParam.parse((await ctx.params).id);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `admin-action:${access.profile.id}`,
      limit: 60,
      windowSeconds: 3600,
    });
    await removeMember(db, actorOf(access), { membershipId });
    return json({ ok: true });
  });
}
