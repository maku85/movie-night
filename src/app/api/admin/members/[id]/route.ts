import { handleApi, json, readJson } from "@/lib/api/respond";
import { actorOf, requireAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { changeRoleSchema, uuidParam } from "@/lib/validation/api";
import { changeMemberRole, removeMember } from "@/services/membership-service";

export const dynamic = "force-dynamic";

export function PATCH(request: Request, ctx: RouteContext<"/api/admin/members/[id]">) {
  return handleApi(request, { mutating: true }, async () => {
    const access = await requireAdminApi();
    const membershipId = uuidParam.parse((await ctx.params).id);
    const { role } = await readJson(request, changeRoleSchema);
    await changeMemberRole(getDb(), actorOf(access), { membershipId, role });
    return json({ ok: true });
  });
}

export function DELETE(request: Request, ctx: RouteContext<"/api/admin/members/[id]">) {
  return handleApi(request, { mutating: true }, async () => {
    const access = await requireAdminApi();
    const membershipId = uuidParam.parse((await ctx.params).id);
    await removeMember(getDb(), actorOf(access), { membershipId });
    return json({ ok: true });
  });
}
