import "server-only";

import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/lib/db/client";
import { DomainError } from "@/lib/errors";
import {
  type Access,
  type AuthUser,
  type GroupMembership,
  type MemberAccess,
  type Profile,
  resolveAccess,
  resolveIdentity,
  resolveMembership,
} from "@/services/access-service";
import { getAuthUser } from "./session";

const getAccess = cache(async (): Promise<{ user: AuthUser; access: Access } | null> => {
  const user = await getAuthUser();
  if (!user) {
    return null;
  }
  return { user, access: await resolveAccess(getDb(), user) };
});

const getIdentity = cache(async (): Promise<{ user: AuthUser; profile: Profile } | null> => {
  const user = await getAuthUser();
  if (!user) {
    return null;
  }
  return { user, profile: await resolveIdentity(getDb(), user) };
});

const getMembership = cache(
  async (
    slug: string,
  ): Promise<{ profile: Profile; membership: GroupMembership | null } | null> => {
    const identity = await getIdentity();
    if (!identity) {
      return null;
    }
    return {
      profile: identity.profile,
      membership: await resolveMembership(getDb(), identity.profile.id, slug),
    };
  },
);

/** For pages that work with or without a session: null when signed out. */
export const getCurrentAccess = getAccess;

/** For pages: a signed-in user, who may or may not belong to the group. */
export async function requireSignedIn() {
  const current = await getAccess();
  if (!current) {
    redirect("/login");
  }
  return current;
}

/** For pages: sends everyone who is not a member where they can sort it out. */
export async function requireMember(): Promise<MemberAccess> {
  const { access } = await requireSignedIn();
  if (access.status === "no-group") {
    redirect("/setup");
  }
  if (access.status === "not-member") {
    redirect("/join");
  }
  return access;
}

/** For pages: a member who is also an administrator. */
export async function requireAdmin(): Promise<MemberAccess> {
  const access = await requireMember();
  if (access.role !== "ADMIN") {
    redirect("/");
  }
  return access;
}

/** For API routes: any signed-in user, member or not. */
export async function requireSignedInApi() {
  const current = await getAccess();
  if (!current) {
    throw new DomainError("UNAUTHENTICATED", "Authentication required");
  }
  return current;
}

/** For API routes: same checks as the page guards, but failures become JSON errors. */
export async function requireMemberApi(): Promise<MemberAccess> {
  const current = await getAccess();
  if (!current) {
    throw new DomainError("UNAUTHENTICATED", "Authentication required");
  }
  if (current.access.status !== "member") {
    throw new DomainError("NOT_A_MEMBER", "Not a member of the group");
  }
  return current.access;
}

export async function requireAdminApi(): Promise<MemberAccess> {
  const access = await requireMemberApi();
  if (access.role !== "ADMIN") {
    throw new DomainError("FORBIDDEN", "Administrator role required");
  }
  return access;
}

export type GroupAccess = GroupMembership & { profile: Profile };

/**
 * For pages of a group (`/g/[slug]/...`): signed-out users go to the login, and everyone who is
 * not a member of that group, or whose slug matches no group, gets the same 404.
 */
export async function requireGroupMember(slug: string): Promise<GroupAccess> {
  const current = await getMembership(slug);
  if (!current) {
    redirect("/login");
  }
  if (!current.membership) {
    notFound();
  }
  return { ...current.membership, profile: current.profile };
}

/** For pages of a group: a member who is also an administrator of that group. */
export async function requireGroupAdmin(slug: string): Promise<GroupAccess> {
  const access = await requireGroupMember(slug);
  if (access.role !== "ADMIN") {
    redirect("/");
  }
  return access;
}

/** For API routes of a group: failures become JSON errors, 404 for a stranger or a bad slug. */
export async function requireGroupMemberApi(slug: string): Promise<GroupAccess> {
  const current = await getMembership(slug);
  if (!current) {
    throw new DomainError("UNAUTHENTICATED", "Authentication required");
  }
  if (!current.membership) {
    throw new DomainError("NOT_FOUND", "Group not found");
  }
  return { ...current.membership, profile: current.profile };
}

export async function requireGroupAdminApi(slug: string): Promise<GroupAccess> {
  const access = await requireGroupMemberApi(slug);
  if (access.role !== "ADMIN") {
    throw new DomainError("FORBIDDEN", "Administrator role required");
  }
  return access;
}

export function actorOf(access: Pick<MemberAccess, "groupId"> & { profile: Profile }) {
  return { groupId: access.groupId, profileId: access.profile.id };
}
