import { handleApi, json } from "@/lib/api/respond";
import { actorOf, requireAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { auditQuerySchema } from "@/lib/validation/api";
import { listAuditLog } from "@/services/audit-service";

export const dynamic = "force-dynamic";

/** The administrative history, newest first. `?page=` and `?pageSize=` (up to 100). */
export function GET(request: Request) {
  return handleApi(request, { mutating: false }, async () => {
    const access = await requireAdminApi();
    const query = auditQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    return json(await listAuditLog(getDb(), actorOf(access), query));
  });
}
