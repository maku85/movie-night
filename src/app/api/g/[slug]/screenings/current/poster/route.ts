import { handleApi } from "@/lib/api/respond";
import { actorOf, requireGroupMemberApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { DomainError } from "@/lib/errors";
import { imageUrl } from "@/lib/tmdb/images";
import { getCurrentScreening } from "@/services/screening-service";

export const dynamic = "force-dynamic";

const FETCH_TIMEOUT_MS = 8000;

/**
 * The poster of the movie of the week, served from our own origin: image.tmdb.org sends no CORS
 * headers, so the browser could not read it to attach it to a share. The path comes from the
 * database, never from the request, so this is not an open proxy.
 */
export function GET(
  request: Request,
  ctx: RouteContext<"/api/g/[slug]/screenings/current/poster">,
) {
  return handleApi(request, { mutating: false }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupMemberApi(slug);
    const screening = await getCurrentScreening(getDb(), actorOf(access));
    const url = imageUrl(screening?.movie.posterPath, "w500");
    if (!url) {
      throw new DomainError("NOT_FOUND", "No poster available");
    }
    let upstream: Response;
    try {
      upstream = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    } catch {
      throw new DomainError("CATALOG_UNAVAILABLE", "The poster is unavailable");
    }
    const type = upstream.headers.get("content-type") ?? "";
    if (!upstream.ok || !type.startsWith("image/")) {
      throw new DomainError("CATALOG_UNAVAILABLE", "The poster is unavailable");
    }
    return new Response(upstream.body, {
      headers: {
        "Content-Type": type,
        // Private: the response depends on the session, and the poster changes with the screening.
        "Cache-Control": "private, max-age=300",
      },
    });
  });
}
