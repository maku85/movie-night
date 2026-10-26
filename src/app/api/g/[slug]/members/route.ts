import { handleApi, json } from "@/lib/api/respond";
import { actorOf, requireGroupMemberApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { listMemberDirectory } from "@/services/membership-service";

export const dynamic = "force-dynamic";

/** Who is in the group: names and avatars, for any member. Roles are for administrators. */
export function GET(request: Request, ctx: RouteContext<"/api/g/[slug]/members">) {
  return handleApi(request, { mutating: false }, async () => {
    const { slug } = await ctx.params;
    const access = await requireGroupMemberApi(slug);
    return json({ members: await listMemberDirectory(getDb(), actorOf(access)) });
  });
}
