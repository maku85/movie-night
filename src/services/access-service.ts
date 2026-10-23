import { and, eq } from "drizzle-orm";
import { groups, memberships, profiles } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";

export type AuthUser = {
  authUserId: string;
  name: string | null;
  email: string;
  image: string | null;
};

export type Profile = typeof profiles.$inferSelect;

export type Access =
  | { status: "no-group"; profile: Profile }
  | { status: "not-member"; profile: Profile; groupId: string }
  | {
      status: "member";
      profile: Profile;
      groupId: string;
      groupName: string;
      membershipId: string;
      role: "ADMIN" | "MEMBER";
    };

export type MemberAccess = Extract<Access, { status: "member" }>;

const MAX_DISPLAY_NAME = 80;

function initialDisplayName(user: AuthUser): string {
  const name = user.name?.trim() || user.email.split("@")[0]?.trim() || "Utente";
  return name.slice(0, MAX_DISPLAY_NAME);
}

/**
 * Maps the authenticated identity to an application profile (created on first sight; afterwards
 * the app owns the display name) and works out what the user may access.
 */
export async function resolveAccess(db: Database, user: AuthUser): Promise<Access> {
  await db
    .insert(profiles)
    .values({
      authUserId: user.authUserId,
      displayName: initialDisplayName(user),
      avatarUrl: user.image,
    })
    .onConflictDoNothing({ target: profiles.authUserId });

  const [profile] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.authUserId, user.authUserId))
    .limit(1);

  const [group] = await db.select({ id: groups.id, name: groups.name }).from(groups).limit(1);
  if (!group) {
    return { status: "no-group", profile };
  }

  const [membership] = await db
    .select({ id: memberships.id, role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.groupId, group.id), eq(memberships.profileId, profile.id)))
    .limit(1);
  if (!membership) {
    return { status: "not-member", profile, groupId: group.id };
  }

  return {
    status: "member",
    profile,
    groupId: group.id,
    groupName: group.name,
    membershipId: membership.id,
    role: membership.role,
  };
}
