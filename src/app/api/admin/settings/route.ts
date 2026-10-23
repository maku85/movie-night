import { handleApi, json, readJson } from "@/lib/api/respond";
import { actorOf, requireAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { settingsSchema } from "@/lib/validation/api";
import { consumeRateLimit } from "@/services/rate-limit-service";
import { getSettings, updateSettings } from "@/services/settings-service";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handleApi(request, { mutating: false }, async () => {
    const access = await requireAdminApi();
    return json({ settings: await getSettings(getDb(), actorOf(access)) });
  });
}

/** Changes only the fields given. The usual day and time go together. */
export function PATCH(request: Request) {
  return handleApi(request, { mutating: true }, async () => {
    const access = await requireAdminApi();
    const change = await readJson(request, settingsSchema);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `admin-action:${access.profile.id}`,
      limit: 60,
      windowSeconds: 3600,
    });
    return json({ settings: await updateSettings(db, actorOf(access), change) });
  });
}
