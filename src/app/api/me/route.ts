import { handleApi, json, readJson } from "@/lib/api/respond";
import { requireIdentityApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { profilePatchSchema } from "@/lib/validation/api";
import { type GroupMembership, listMemberships } from "@/services/access-service";
import { countMembers } from "@/services/group-list-service";
import { updateAvatar, updateDisplayName } from "@/services/profile-service";

export const dynamic = "force-dynamic";

function body(
  current: Awaited<ReturnType<typeof requireIdentityApi>>,
  memberships: readonly GroupMembership[],
  sizes: ReadonlyMap<string, number>,
) {
  const { profile } = current;
  return {
    profile: {
      id: profile.id,
      displayName: profile.displayName,
      avatarUrl: profile.avatarUrl,
      avatarColor: profile.avatarColor,
      avatarCreature: profile.avatarCreature,
      username: profile.username,
    },
    memberships: memberships.map(({ slug, groupName, role, groupId }) => ({
      slug,
      groupName,
      role,
      members: sizes.get(groupId) ?? 0,
    })),
  };
}

async function bodyFor(current: Awaited<ReturnType<typeof requireIdentityApi>>) {
  const db = getDb();
  const memberships = await listMemberships(db, current.profile.id);
  const sizes = await countMembers(
    db,
    memberships.map((membership) => membership.groupId),
  );
  return body(current, memberships, sizes);
}

export function GET(request: Request) {
  return handleApi(request, { mutating: false }, async () => {
    const current = await requireIdentityApi();
    return json(await bodyFor(current));
  });
}

export function PATCH(request: Request) {
  return handleApi(request, { mutating: true }, async () => {
    const current = await requireIdentityApi();
    const { displayName, avatarColor, avatarCreature } = await readJson(
      request,
      profilePatchSchema,
    );
    if (displayName !== undefined) {
      await updateDisplayName(getDb(), current.profile.id, displayName);
      current.profile.displayName = displayName;
    }
    await updateAvatar(getDb(), current.profile.id, { avatarColor, avatarCreature });
    if (avatarColor !== undefined) current.profile.avatarColor = avatarColor;
    if (avatarCreature !== undefined) current.profile.avatarCreature = avatarCreature;
    return json(await bodyFor(current));
  });
}
