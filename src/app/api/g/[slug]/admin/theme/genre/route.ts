import { handleApi, json } from "@/lib/api/respond";
import { actorOf, requireGroupAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getTmdbClient } from "@/lib/tmdb/server";
import { consumeRateLimit } from "@/services/rate-limit-service";
import { drawThemeGenre } from "@/services/theme-service";

export const dynamic = "force-dynamic";

/**
 * Draws the genre of the next evening and announces it as the theme. The answer carries the
 * genres that were on the wheel, for the animation only.
 */
export function POST(request: Request, ctx: RouteContext<"/api/g/[slug]/admin/theme/genre">) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `admin-action:${access.profile.id}`,
      limit: 60,
      windowSeconds: 3600,
    });
    const { theme, genre, wheel, excluded } = await drawThemeGenre(
      db,
      getTmdbClient(),
      actorOf(access),
    );
    return json({
      theme,
      genre: genre.name,
      genres: wheel.map((item) => item.name),
      excluded: excluded.map((item) => item.name),
    });
  });
}
