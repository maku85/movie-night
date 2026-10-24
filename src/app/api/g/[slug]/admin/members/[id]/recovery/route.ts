import { handleApi, json } from "@/lib/api/respond";
import { actorOf, requireGroupAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getServerEnv } from "@/lib/env/server";
import { uuidParam } from "@/lib/validation/api";
import { createRecoveryInvitation } from "@/services/invitation-service";
import { consumeRateLimit } from "@/services/rate-limit-service";

export const dynamic = "force-dynamic";

export function POST(
  request: Request,
  ctx: RouteContext<"/api/g/[slug]/admin/members/[id]/recovery">,
) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    const membershipId = uuidParam.parse((await ctx.params).id);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `invitation-create:${access.profile.id}`,
      limit: 30,
      windowSeconds: 3600,
    });
    const invitation = await createRecoveryInvitation(db, actorOf(access), { membershipId });
    // The token only exists in this response: it is not stored anywhere.
    return json(
      {
        id: invitation.id,
        url: `${getServerEnv().APP_URL.replace(/\/$/, "")}/invite/${invitation.token}`,
        expiresAt: invitation.expiresAt,
      },
      201,
    );
  });
}
