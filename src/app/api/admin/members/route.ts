import { handleApi, json } from "@/lib/api/respond";
import { actorOf, requireAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { listMembers } from "@/services/membership-service";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handleApi(request, { mutating: false }, async () => {
    const access = await requireAdminApi();
    return json({ members: await listMembers(getDb(), actorOf(access)) });
  });
}
