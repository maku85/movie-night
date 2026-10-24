import { handleApi, json } from "@/lib/api/respond";
import { actorOf, requireAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getFeatureStates } from "@/services/feature-service";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handleApi(request, { mutating: false }, async () => {
    const access = await requireAdminApi();
    return json({ features: await getFeatureStates(getDb(), actorOf(access)) });
  });
}
