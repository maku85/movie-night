import { handleApi, json, readJson } from "@/lib/api/respond";
import { requireSignedInApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { profileUpdateSchema } from "@/lib/validation/api";
import { type GroupMembership, listMemberships } from "@/services/access-service";
import { countMembers } from "@/services/group-list-service";
import { updateDisplayName } from "@/services/profile-service";

export const dynamic = "force-dynamic";

function body(
  current: Awaited<ReturnType<typeof requireSignedInApi>>,
  memberships: readonly GroupMembership[],
  sizes: ReadonlyMap<string, number>,
) {
  const { access } = current;
  return {
    profile: {
      id: access.profile.id,
      displayName: access.profile.displayName,
      avatarUrl: access.profile.avatarUrl,
      username: access.profile.username,
    },
    membership:
      access.status === "member"
        ? { groupId: access.groupId, groupName: access.groupName, role: access.role }
        : null,
    memberships: memberships.map(({ slug, groupName, role, groupId }) => ({
      slug,
      groupName,
      role,
      members: sizes.get(groupId) ?? 0,
    })),
  };
}

async function bodyFor(current: Awaited<ReturnType<typeof requireSignedInApi>>) {
  const db = getDb();
  const memberships = await listMemberships(db, current.access.profile.id);
  const sizes = await countMembers(
    db,
    memberships.map((membership) => membership.groupId),
  );
  return body(current, memberships, sizes);
}

export function GET(request: Request) {
  return handleApi(request, { mutating: false }, async () => {
    const current = await requireSignedInApi();
    return json(await bodyFor(current));
  });
}

export function PATCH(request: Request) {
  return handleApi(request, { mutating: true }, async () => {
    const current = await requireSignedInApi();
    const { displayName } = await readJson(request, profileUpdateSchema);
    await updateDisplayName(getDb(), current.access.profile.id, displayName);
    current.access.profile.displayName = displayName;
    return json(await bodyFor(current));
  });
}
