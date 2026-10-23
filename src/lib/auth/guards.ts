import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/lib/db/client";
import { DomainError } from "@/lib/errors";
import {
  type Access,
  type AuthUser,
  type MemberAccess,
  resolveAccess,
} from "@/services/access-service";
import { getAuthUser } from "./session";

const getAccess = cache(async (): Promise<{ user: AuthUser; access: Access } | null> => {
  const user = await getAuthUser();
  if (!user) {
    return null;
  }
  return { user, access: await resolveAccess(getDb(), user) };
});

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

export function actorOf(access: MemberAccess) {
  return { groupId: access.groupId, profileId: access.profile.id };
}
