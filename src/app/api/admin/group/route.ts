import { handleApi, json, readJson } from "@/lib/api/respond";
import { actorOf, requireAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { renameGroupSchema } from "@/lib/validation/api";
import { renameGroup } from "@/services/group-service";
import { consumeRateLimit } from "@/services/rate-limit-service";

export const dynamic = "force-dynamic";

export function PATCH(request: Request) {
  return handleApi(request, { mutating: true }, async () => {
    const access = await requireAdminApi();
    const input = await readJson(request, renameGroupSchema);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `admin-action:${access.profile.id}`,
      limit: 60,
      windowSeconds: 3600,
    });
    return json({ group: await renameGroup(db, actorOf(access), input) });
  });
}
