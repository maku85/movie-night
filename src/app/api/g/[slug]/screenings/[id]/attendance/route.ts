import { handleApi, json, readJson } from "@/lib/api/respond";
import { actorOf, requireGroupMemberApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { attendanceSchema, uuidParam } from "@/lib/validation/api";
import { getAttendance, setAttendance } from "@/services/attendance-service";
import { consumeRateLimit } from "@/services/rate-limit-service";

export const dynamic = "force-dynamic";

export function GET(
  request: Request,
  ctx: RouteContext<"/api/g/[slug]/screenings/[id]/attendance">,
) {
  return handleApi(request, { mutating: false }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupMemberApi(slug);
    const screeningId = uuidParam.parse((await ctx.params).id);
    const attendance = await getAttendance(getDb(), actorOf(access), [screeningId]);
    return json({ attendance: attendance.get(screeningId) });
  });
}

/** The signed-in member's own answer; there is no way to answer for someone else. */
export function PUT(
  request: Request,
  ctx: RouteContext<"/api/g/[slug]/screenings/[id]/attendance">,
) {
  return handleApi(request, { mutating: true }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupMemberApi(slug);
    const screeningId = uuidParam.parse((await ctx.params).id);
    const { status } = await readJson(request, attendanceSchema);
    const db = getDb();
    await consumeRateLimit(db, {
      key: `attendance:${access.profile.id}`,
      limit: 60,
      windowSeconds: 60,
    });
    return json({ status: await setAttendance(db, actorOf(access), screeningId, status) });
  });
}
