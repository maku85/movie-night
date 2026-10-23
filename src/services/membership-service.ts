import { and, asc, count, eq } from "drizzle-orm";
import { memberships, profiles } from "@/lib/db/schema";
import { lockGroup, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { recordAudit } from "./audit-service";
import { type Actor, assertAdmin, assertMember } from "./authorization";

export type MemberSummary = {
  membershipId: string;
  profileId: string;
  displayName: string;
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
      role: memberships.role,
      joinedAt: memberships.joinedAt,
    })
    .from(memberships)
    .innerJoin(profiles, eq(profiles.id, memberships.profileId))
    .where(eq(memberships.groupId, actor.groupId))
    .orderBy(asc(memberships.joinedAt));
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

/**
 * Removes a member; the proposals go with the membership (database cascade). The last
 * administrator can never be removed.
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
    await tx.delete(memberships).where(eq(memberships.id, target.id));
    await recordAudit(tx, {
      groupId: actor.groupId,
      actorProfileId: actor.profileId,
      action: "member.removed",
      entityType: "membership",
      entityId: target.id,
      details: { profileId: target.profileId, role: target.role },
    });
  });
}
