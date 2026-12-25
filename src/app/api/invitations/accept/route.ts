import { handleApi, json, readJson } from "@/lib/api/respond";
import { requireIdentityApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getServerEnv } from "@/lib/env/server";
import { acceptInvitationSchema } from "@/lib/validation/api";
import { acceptInvitation } from "@/services/invitation-service";
import { consumeRateLimit } from "@/services/rate-limit-service";

export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return handleApi(request, { mutating: true }, async () => {
    const { profile } = await requireIdentityApi();
    const { token } = await readJson(request, acceptInvitationSchema);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `invitation-accept:${profile.id}`,
      limit: 10,
      windowSeconds: 600,
    });
    const result = await acceptInvitation(
      db,
      { token, profileId: profile.id },
      { maxMembers: getServerEnv().MAX_GROUP_MEMBERS },
    );
    return json({ groupId: result.groupId }, 201);
  });
}
