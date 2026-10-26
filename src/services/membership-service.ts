import { and, asc, count, eq, inArray } from "drizzle-orm";
import { memberships, profiles, screeningAttendance, screenings } from "@/lib/db/schema";
import { lockGroup, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { recordAudit } from "./audit-service";
import { type Actor, assertAdmin, assertMember } from "./authorization";
import { ACTIVE_STATUSES } from "./screening-queries";

export type MemberSummary = {
  membershipId: string;
  profileId: string;
  displayName: string;
  avatarColor: string | null;
  avatarCreature: string | null;
  role: "ADMIN" | "MEMBER";
  joinedAt: Date;
};

export async function listMembers(db: Database, actor: Actor): Promise<MemberSummary[]> {
  await assertMember(db, actor);
  return db
    .select({
      membershipId: memberships.id,
      profileId: profiles.id,
      displayName: profiles.displayName,
      avatarColor: profiles.avatarColor,
      avatarCreature: profiles.avatarCreature,
      role: memberships.role,
      joinedAt: memberships.joinedAt,
    })
    .from(memberships)
    .innerJoin(profiles, eq(profiles.id, memberships.profileId))
    .where(eq(memberships.groupId, actor.groupId))
    .orderBy(asc(memberships.joinedAt));
}

export type MemberDirectoryEntry = {
  profileId: string;
  displayName: string;
  avatarColor: string | null;
  avatarCreature: string | null;
};

/** Who is in the group, for any member: names and avatars only, no roles or join dates. */
export async function listMemberDirectory(
  db: Database,
  actor: Actor,
): Promise<MemberDirectoryEntry[]> {
  await assertMember(db, actor);
  return db
    .select({
      profileId: profiles.id,
      displayName: profiles.displayName,
      avatarColor: profiles.avatarColor,
      avatarCreature: profiles.avatarCreature,
    })
    .from(memberships)
    .innerJoin(profiles, eq(profiles.id, memberships.profileId))
    .where(eq(memberships.groupId, actor.groupId))
    .orderBy(asc(profiles.displayName), asc(profiles.id));
}

async function findTarget(db: Database, actor: Actor, membershipId: string) {
  const [target] = await db
    .select()
    .from(memberships)
    .where(and(eq(memberships.id, membershipId), eq(memberships.groupId, actor.groupId)))
    .limit(1);
  if (!target) {
    throw new DomainError("NOT_FOUND", "Member not found");
  }
  return target;
}

async function countAdmins(db: Database, groupId: string): Promise<number> {
  const [{ total }] = await db
    .select({ total: count() })
    .from(memberships)
    .where(and(eq(memberships.groupId, groupId), eq(memberships.role, "ADMIN")));
  return total;
}

/** Promotes or demotes a member. The last administrator can never be demoted. */
export async function changeMemberRole(
  db: Database,
  actor: Actor,
  input: { membershipId: string; role: "ADMIN" | "MEMBER" },
): Promise<void> {
  await withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertAdmin(tx, actor);
    const target = await findTarget(tx, actor, input.membershipId);
    if (target.role === input.role) {
      return;
    }
    if (target.role === "ADMIN" && (await countAdmins(tx, actor.groupId)) <= 1) {
      throw new DomainError("LAST_ADMIN", "The last administrator cannot be demoted");
    }
    await tx.update(memberships).set({ role: input.role }).where(eq(memberships.id, target.id));
    await recordAudit(tx, {
      groupId: actor.groupId,
      actorProfileId: actor.profileId,
      action: "member.role_changed",
      entityType: "membership",
      entityId: target.id,
      details: { from: target.role, to: input.role },
    });
  });
}

type Membership = typeof memberships.$inferSelect;

/**
 * Deletes a membership inside a transaction that holds the group lock. The proposals go with it
 * (database cascade) and so does the answer for the active screening; answers on watched
 * screenings stay, they are history. Nothing outside this group is touched.
 */
async function dropMembership(
  tx: Database,
  groupId: string,
  actorProfileId: string,
  target: Membership,
  action: "member.removed" | "member.left",
): Promise<void> {
  await tx.delete(memberships).where(eq(memberships.id, target.id));
  // Someone who has left must not count among those coming.
  await tx.delete(screeningAttendance).where(
    and(
      eq(screeningAttendance.profileId, target.profileId),
      inArray(
        screeningAttendance.screeningId,
        tx
          .select({ id: screenings.id })
          .from(screenings)
          .where(and(eq(screenings.groupId, groupId), inArray(screenings.status, ACTIVE_STATUSES))),
      ),
    ),
  );
  await recordAudit(tx, {
    groupId,
    actorProfileId,
    action,
    entityType: "membership",
    entityId: target.id,
    details: { profileId: target.profileId, role: target.role },
  });
}

/**
 * Removes a member. The last administrator can never be removed.
 */
export async function removeMember(
  db: Database,
  actor: Actor,
  input: { membershipId: string },
): Promise<void> {
  await withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertAdmin(tx, actor);
    const target = await findTarget(tx, actor, input.membershipId);
    if (target.role === "ADMIN" && (await countAdmins(tx, actor.groupId)) <= 1) {
      throw new DomainError("LAST_ADMIN", "The last administrator cannot be removed");
    }
    await dropMembership(tx, actor.groupId, actor.profileId, target, "member.removed");
  });
}

/**
 * A member leaves the group (MG-13), with the same consequences as being removed: their proposals
 * are deleted (D1) and the last administrator cannot go, or the group would have nobody to run it.
 * Their other groups are not touched.
 */
export async function leaveGroup(db: Database, actor: Actor): Promise<void> {
  await assertMember(db, actor);
  await withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertMember(tx, actor);
    const [own] = await tx
      .select()
      .from(memberships)
      .where(
        and(eq(memberships.groupId, actor.groupId), eq(memberships.profileId, actor.profileId)),
      )
      .limit(1);
    if (!own) {
      throw new DomainError("NOT_A_MEMBER", "Not a member of the group");
    }
    if (own.role === "ADMIN" && (await countAdmins(tx, actor.groupId)) <= 1) {
      throw new DomainError("LAST_ADMIN", "The last administrator cannot leave the group");
    }
    await dropMembership(tx, actor.groupId, actor.profileId, own, "member.left");
  });
}
