import { handleApi, json, readJson } from "@/lib/api/respond";
import { requireSignedInApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { acceptInvitationSchema } from "@/lib/validation/api";
import { acceptInvitation } from "@/services/invitation-service";
import { consumeRateLimit } from "@/services/rate-limit-service";

export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return handleApi(request, { mutating: true }, async () => {
    const { access } = await requireSignedInApi();
    const { token } = await readJson(request, acceptInvitationSchema);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `invitation-accept:${access.profile.id}`,
      limit: 10,
      windowSeconds: 600,
    });
    const result = await acceptInvitation(db, { token, profileId: access.profile.id });
    return json({ groupId: result.groupId }, 201);
  });
}
