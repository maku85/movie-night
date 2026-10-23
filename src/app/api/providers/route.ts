import { handleApi, json } from "@/lib/api/respond";
import { requireMemberApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getTmdbClient } from "@/lib/tmdb/server";
import { loadGroupContext } from "@/services/group-context-service";

export const dynamic = "force-dynamic";

/** The streaming services TMDB lists for the group's country, with the group's choice marked. */
export function GET(request: Request) {
  return handleApi(request, { mutating: false }, async () => {
    const access = await requireMemberApi();
    const context = await loadGroupContext(getDb(), access.groupId);
    const catalog = await getTmdbClient().getAvailableProviders(context.region);
    return json({
      region: context.region,
      providers: catalog.map((provider) => ({
        ...provider,
        selected: context.providerIds.has(provider.id),
      })),
    });
  });
}
