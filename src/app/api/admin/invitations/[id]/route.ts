import { handleApi, json } from "@/lib/api/respond";
import { actorOf, requireAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { uuidParam } from "@/lib/validation/api";
import { revokeInvitation } from "@/services/invitation-service";
import { consumeRateLimit } from "@/services/rate-limit-service";

export const dynamic = "force-dynamic";

export function DELETE(request: Request, ctx: RouteContext<"/api/admin/invitations/[id]">) {
  return handleApi(request, { mutating: true }, async () => {
    const access = await requireAdminApi();
    const invitationId = uuidParam.parse((await ctx.params).id);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `admin-action:${access.profile.id}`,
      limit: 60,
      windowSeconds: 3600,
    });
    await revokeInvitation(db, actorOf(access), invitationId);
    return json({ ok: true });
  });
}
