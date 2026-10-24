import { handleApi, json, readJson } from "@/lib/api/respond";
import { actorOf, requireGroupAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getServerEnv } from "@/lib/env/server";
import { createInvitationSchema } from "@/lib/validation/api";
import { createInvitation, listInvitations } from "@/services/invitation-service";
import { consumeRateLimit } from "@/services/rate-limit-service";

export const dynamic = "force-dynamic";

export function GET(request: Request, ctx: RouteContext<"/api/g/[slug]/admin/invitations">) {
  return handleApi(request, { mutating: false }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    return json({ invitations: await listInvitations(getDb(), actorOf(access)) });
  });
}

export function POST(request: Request, ctx: RouteContext<"/api/g/[slug]/admin/invitations">) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    const input = await readJson(request, createInvitationSchema);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `invitation-create:${access.profile.id}`,
      limit: 30,
      windowSeconds: 3600,
    });
    const invitation = await createInvitation(db, actorOf(access), input);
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
