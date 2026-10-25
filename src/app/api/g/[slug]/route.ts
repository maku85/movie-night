import { handleApi, json, readJson } from "@/lib/api/respond";
import { actorOf, requireGroupAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { deleteGroupSchema } from "@/lib/validation/api";
import { deleteGroup } from "@/services/group-service";
import { consumeRateLimit } from "@/services/rate-limit-service";

export const dynamic = "force-dynamic";

/**
 * Deletes the group and everything in it, for good (MG-15). The body carries the name of the group
 * as the admin typed it; the service compares it with the real one.
 */
export function DELETE(request: Request, ctx: RouteContext<"/api/g/[slug]">) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    const input = await readJson(request, deleteGroupSchema);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `group-delete:${access.profile.id}`,
      limit: 5,
      windowSeconds: 3600,
    });
    await deleteGroup(db, actorOf(access), input);
    return json({ deleted: true });
  });
}
