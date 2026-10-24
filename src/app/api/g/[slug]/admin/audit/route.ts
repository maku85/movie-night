import { handleApi, json } from "@/lib/api/respond";
import { actorOf, requireGroupAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { auditQuerySchema } from "@/lib/validation/api";
import { listAuditLog } from "@/services/audit-service";

export const dynamic = "force-dynamic";

/** The administrative history, newest first. `?page=` and `?pageSize=` (up to 100). */
export function GET(request: Request, ctx: RouteContext<"/api/g/[slug]/admin/audit">) {
  return handleApi(request, { mutating: false }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    const query = auditQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    return json(await listAuditLog(getDb(), actorOf(access), query));
  });
}
