import { handleApi, json, readJson } from "@/lib/api/respond";
import { actorOf, requireGroupAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getTmdbClient } from "@/lib/tmdb/server";
import { settingsSchema } from "@/lib/validation/api";
import { consumeRateLimit } from "@/services/rate-limit-service";
import { getSettings, updateSettings } from "@/services/settings-service";

export const dynamic = "force-dynamic";

export function GET(request: Request, ctx: RouteContext<"/api/g/[slug]/admin/settings">) {
  return handleApi(request, { mutating: false }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    return json({ settings: await getSettings(getDb(), actorOf(access)) });
  });
}

/** Changes only the fields given. The usual day and time go together. */
export function PATCH(request: Request, ctx: RouteContext<"/api/g/[slug]/admin/settings">) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    const change = await readJson(request, settingsSchema);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `admin-action:${access.profile.id}`,
      limit: 60,
      windowSeconds: 3600,
    });
    return json({ settings: await updateSettings(db, actorOf(access), change, getTmdbClient()) });
  });
}
