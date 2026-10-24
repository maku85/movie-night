import { handleApi, json, readJson } from "@/lib/api/respond";
import { actorOf, requireGroupAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getTmdbClient } from "@/lib/tmdb/server";
import { providerIdsSchema } from "@/lib/validation/catalog";
import { loadGroupContext } from "@/services/group-context-service";
import { listGroupProviders, setGroupProviders } from "@/services/provider-service";
import { consumeRateLimit } from "@/services/rate-limit-service";

export const dynamic = "force-dynamic";

/** Replaces the group's streaming services in one step. At least one is required. */
export function PUT(request: Request, ctx: RouteContext<"/api/g/[slug]/admin/providers">) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    const { providerIds } = await readJson(request, providerIdsSchema);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `admin-action:${access.profile.id}`,
      limit: 60,
      windowSeconds: 3600,
    });
    const { region } = await loadGroupContext(db, access.groupId);
    const catalog = await getTmdbClient().getAvailableProviders(region);
    await setGroupProviders(db, actorOf(access), { providerIds }, catalog);
    return json({ providers: await listGroupProviders(db, access.groupId) });
  });
}
