import { handleApi, json, readJson } from "@/lib/api/respond";
import { requireSignedInApi } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { profileUpdateSchema } from "@/lib/validation/api";
import { updateDisplayName } from "@/services/profile-service";

export const dynamic = "force-dynamic";

function body(current: Awaited<ReturnType<typeof requireSignedInApi>>) {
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
  };
}

export function GET(request: Request) {
  return handleApi(request, { mutating: false }, async () =>
    json(body(await requireSignedInApi())),
  );
}

export function PATCH(request: Request) {
  return handleApi(request, { mutating: true }, async () => {
    const current = await requireSignedInApi();
    const { displayName } = await readJson(request, profileUpdateSchema);
    await updateDisplayName(getDb(), current.access.profile.id, displayName);
    current.access.profile.displayName = displayName;
    return json(body(current));
  });
}
