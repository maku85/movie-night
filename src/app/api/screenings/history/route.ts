import { handleApi, json } from "@/lib/api/respond";
import { actorOf, requireMemberApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { historyQuerySchema } from "@/lib/validation/api";
import { listScreeningHistory } from "@/services/screening-service";

export const dynamic = "force-dynamic";

/** The movies the group watched, newest first. `?page=` and `?pageSize=` (up to 50). */
export function GET(request: Request) {
  return handleApi(request, { mutating: false }, async () => {
    const access = await requireMemberApi();
    const query = historyQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    return json(await listScreeningHistory(getDb(), actorOf(access), query));
  });
}
