import { handleApi, json } from "@/lib/api/respond";
import { actorOf, requireMemberApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getTmdbClient } from "@/lib/tmdb/server";
import { getSharedPool } from "@/services/watchlist-service";

export const dynamic = "force-dynamic";

/** The shared candidate pool with proponent counts, plus what is proposed but not drawable. */
export function GET(request: Request) {
  return handleApi(request, { mutating: false }, async () => {
    const access = await requireMemberApi();
    return json(await getSharedPool(getDb(), getTmdbClient(), actorOf(access)));
  });
}
