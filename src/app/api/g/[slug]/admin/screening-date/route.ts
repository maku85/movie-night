import { handleApi, json, readJson } from "@/lib/api/respond";
import { actorOf, requireGroupAdminApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { screeningDateSchema } from "@/lib/validation/api";
import { consumeRateLimit } from "@/services/rate-limit-service";
import { announceScreeningDate, clearScreeningDate } from "@/services/screening-date-service";

export const dynamic = "force-dynamic";

/** Announces the date of the next evening; 409 `SCREENING_ACTIVE` while one is already set. */
export function PUT(request: Request, ctx: RouteContext<"/api/g/[slug]/admin/screening-date">) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    const input = await readJson(request, screeningDateSchema);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `admin-action:${access.profile.id}`,
      limit: 60,
      windowSeconds: 3600,
    });
    const scheduledFor = await announceScreeningDate(db, actorOf(access), input);
    return json({ scheduledFor: scheduledFor.toISOString() });
  });
}

/** Withdraws the announced date. */
export function DELETE(request: Request, ctx: RouteContext<"/api/g/[slug]/admin/screening-date">) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupAdminApi(slug);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `admin-action:${access.profile.id}`,
      limit: 60,
      windowSeconds: 3600,
    });
    await clearScreeningDate(db, actorOf(access));
    return json({ scheduledFor: null });
  });
}
