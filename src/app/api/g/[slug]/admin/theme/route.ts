import { handleApi, json, readJson } from "@/lib/api/respond";
import { actorOf, requireGroupAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { themeSchema } from "@/lib/validation/features";
import { consumeRateLimit } from "@/services/rate-limit-service";
import { announceTheme, clearTheme } from "@/services/theme-service";

export const dynamic = "force-dynamic";

/** Announces the theme of the next evening, replacing the current one. */
export function PUT(request: Request, ctx: RouteContext<"/api/g/[slug]/admin/theme">) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    const theme = await readJson(request, themeSchema);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `admin-action:${access.profile.id}`,
      limit: 60,
      windowSeconds: 3600,
    });
    return json({ theme: await announceTheme(db, actorOf(access), theme) });
  });
}

/** Removes the announced theme. */
export function DELETE(request: Request, ctx: RouteContext<"/api/g/[slug]/admin/theme">) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `admin-action:${access.profile.id}`,
      limit: 60,
      windowSeconds: 3600,
    });
    await clearTheme(db, actorOf(access));
    return json({ theme: null });
  });
}
