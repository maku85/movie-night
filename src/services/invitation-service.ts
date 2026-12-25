import { and, count, desc, eq, inArray, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  DEFAULT_INVITATION_DAYS,
  MAX_GROUP_MEMBERS,
  RECOVERY_INVITATION_HOURS,
} from "@/lib/constants";
import { groups, invitations, memberships, profiles } from "@/lib/db/schema";
import { lockGroup, lockProfiles, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { generateToken, hashToken } from "@/lib/security/tokens";
import { recordAudit } from "./audit-service";
import { type Actor, assertAdmin } from "./authorization";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export type InvitationStatus = "PENDING" | "EXPIRED" | "USED" | "REVOKED";

type InvitationRow = typeof invitations.$inferSelect;

export function invitationStatus(invitation: InvitationRow, now: Date): InvitationStatus {
  if (invitation.consumedAt) return "USED";
  if (invitation.revokedAt) return "REVOKED";
  if (invitation.expiresAt <= now) return "EXPIRED";
  return "PENDING";
}

const ERROR_BY_STATUS = {
  USED: ["INVITATION_USED", "Invitation already used"],
  REVOKED: ["INVITATION_REVOKED", "Invitation revoked"],
  EXPIRED: ["INVITATION_EXPIRED", "Invitation expired"],
} as const;

function assertUsable(invitation: InvitationRow, now: Date): void {
  const status = invitationStatus(invitation, now);
  if (status !== "PENDING") {
    const [code, message] = ERROR_BY_STATUS[status];
    throw new DomainError(code, message);
  }
}

type Options = { now?: Date };

/** The raw token is returned once and never stored: only its hash is. */
export async function createInvitation(
  db: Database,
  actor: Actor,
  input: { expiresInDays?: number } = {},
  { now = new Date() }: Options = {},
): Promise<{ id: string; token: string; expiresAt: Date }> {
  await assertAdmin(db, actor);

  const token = generateToken();
  const expiresAt = new Date(
    now.getTime() + (input.expiresInDays ?? DEFAULT_INVITATION_DAYS) * DAY_MS,
  );

  return withTransaction(db, async (tx) => {
    const [invitation] = await tx
      .insert(invitations)
      .values({
        groupId: actor.groupId,
        tokenHash: hashToken(token),
        createdBy: actor.profileId,
        expiresAt,
      })
      .returning({ id: invitations.id });
    await recordAudit(tx, {
      groupId: actor.groupId,
      actorProfileId: actor.profileId,
      action: "invitation.created",
      entityType: "invitation",
      entityId: invitation.id,
      details: { expiresAt: expiresAt.toISOString() },
    });
    return { id: invitation.id, token, expiresAt };
  });
}

/**
 * An invitation that restores a member's access instead of adding a seat. Whoever accepts it, with
 * a new sign-in, takes over the member's profile: role, proposals and history stay where they are.
 * Only one recovery link per member stays usable: a new one revokes the previous.
 */
export async function createRecoveryInvitation(
  db: Database,
  actor: Actor,
  input: { membershipId: string },
  { now = new Date() }: Options = {},
): Promise<{ id: string; token: string; expiresAt: Date }> {
  const token = generateToken();
  const expiresAt = new Date(now.getTime() + RECOVERY_INVITATION_HOURS * HOUR_MS);

  return withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertAdmin(tx, actor);
    const [target] = await tx
      .select({ id: memberships.id, profileId: memberships.profileId })
      .from(memberships)
      .where(and(eq(memberships.id, input.membershipId), eq(memberships.groupId, actor.groupId)))
      .limit(1);
    if (!target) {
      throw new DomainError("NOT_FOUND", "Member not found");
    }
    // The person asking is signed in already, so they have nothing to recover.
    if (target.profileId === actor.profileId) {
      throw new DomainError("FORBIDDEN", "You cannot recover your own account");
    }
    // Recovery moves the sign-in of the whole profile, and the profile is the same in every group
    // it belongs to (MG-10). Checked again when the link is used.
    await assertAdministersAllGroupsOf(tx, actor.profileId, target.profileId);

    await tx
      .update(invitations)
      .set({ revokedAt: now })
      .where(
        and(
          eq(invitations.recoversMembershipId, target.id),
          isNull(invitations.consumedAt),
          isNull(invitations.revokedAt),
        ),
      );
    const [invitation] = await tx
      .insert(invitations)
      .values({
        groupId: actor.groupId,
        tokenHash: hashToken(token),
        createdBy: actor.profileId,
        expiresAt,
        recoversMembershipId: target.id,
      })
      .returning({ id: invitations.id });
    await recordAudit(tx, {
      groupId: actor.groupId,
      actorProfileId: actor.profileId,
      action: "member.recovery_created",
      entityType: "membership",
      entityId: target.id,
      details: { invitationId: invitation.id, expiresAt: expiresAt.toISOString() },
    });
    return { id: invitation.id, token, expiresAt };
  });
}

/**
 * Recovery gives someone's profile to a new sign-in, so it is only for who administers every group
 * that profile is in. Throws RECOVERY_NOT_ALLOWED otherwise.
 */
async function assertAdministersAllGroupsOf(
  tx: Database,
  adminProfileId: string,
  targetProfileId: string,
): Promise<string[]> {
  const targetGroups = (
    await tx
      .select({ groupId: memberships.groupId })
      .from(memberships)
      .where(eq(memberships.profileId, targetProfileId))
  ).map((row) => row.groupId);
  if (targetGroups.length === 0) {
    return targetGroups;
  }
  const administered = await tx
    .select({ groupId: memberships.groupId })
    .from(memberships)
    .where(
      and(
        eq(memberships.profileId, adminProfileId),
        eq(memberships.role, "ADMIN"),
        inArray(memberships.groupId, targetGroups),
      ),
    );
  if (administered.length !== targetGroups.length) {
    throw new DomainError(
      "RECOVERY_NOT_ALLOWED",
      "The member is in groups the admin does not administer",
    );
  }
  return targetGroups;
}

export type InvitationSummary = {
  id: string;
  status: InvitationStatus;
  createdByName: string;
  createdAt: Date;
  expiresAt: Date;
  /** Set for a recovery invitation: the member whose access it restores. */
  recoversDisplayName: string | null;
};

export async function listInvitations(
  db: Database,
  actor: Actor,
  { now = new Date() }: Options = {},
): Promise<InvitationSummary[]> {
  await assertAdmin(db, actor);
  const recovered = alias(profiles, "recovered");
  const rows = await db
    .select({
      invitation: invitations,
      createdByName: profiles.displayName,
      recoversDisplayName: recovered.displayName,
    })
    .from(invitations)
    .innerJoin(profiles, eq(profiles.id, invitations.createdBy))
    .leftJoin(memberships, eq(memberships.id, invitations.recoversMembershipId))
    .leftJoin(recovered, eq(recovered.id, memberships.profileId))
    .where(eq(invitations.groupId, actor.groupId))
    .orderBy(desc(invitations.createdAt));
  return rows.map(({ invitation, createdByName, recoversDisplayName }) => ({
    id: invitation.id,
    status: invitationStatus(invitation, now),
    createdByName,
    createdAt: invitation.createdAt,
    expiresAt: invitation.expiresAt,
    recoversDisplayName,
  }));
}

export async function revokeInvitation(
  db: Database,
  actor: Actor,
  invitationId: string,
  { now = new Date() }: Options = {},
): Promise<void> {
  await assertAdmin(db, actor);

  await withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    const [invitation] = await tx
      .select()
      .from(invitations)
      .where(and(eq(invitations.id, invitationId), eq(invitations.groupId, actor.groupId)))
      .limit(1);
    if (!invitation) {
      throw new DomainError("NOT_FOUND", "Invitation not found");
    }
    if (invitation.consumedAt) {
      throw new DomainError("INVITATION_USED", "A used invitation cannot be revoked");
    }
    if (invitation.revokedAt) {
      return;
    }
    await tx.update(invitations).set({ revokedAt: now }).where(eq(invitations.id, invitation.id));
    await recordAudit(tx, {
      groupId: actor.groupId,
      actorProfileId: actor.profileId,
      action: "invitation.revoked",
      entityType: "invitation",
      entityId: invitation.id,
    });
  });
}

export type InvitationPreview = {
  groupName: string;
  slug: string;
  /** Set for a recovery invitation: the member whose access it restores. */
  recovery: { displayName: string } | null;
};

/** Public check used by the invitation page. Throws the reason an invitation cannot be used. */
export async function previewInvitation(
  db: Database,
  token: string,
  { now = new Date() }: Options = {},
): Promise<InvitationPreview> {
  const [row] = await db
    .select({
      invitation: invitations,
      groupName: groups.name,
      slug: groups.slug,
      recoversDisplayName: profiles.displayName,
    })
    .from(invitations)
    .innerJoin(groups, eq(groups.id, invitations.groupId))
    .leftJoin(memberships, eq(memberships.id, invitations.recoversMembershipId))
    .leftJoin(profiles, eq(profiles.id, memberships.profileId))
    .where(eq(invitations.tokenHash, hashToken(token)))
    .limit(1);
  if (!row) {
    throw new DomainError("INVITATION_INVALID", "Invitation not found");
  }
  assertUsable(row.invitation, now);
  return {
    groupName: row.groupName,
    slug: row.slug,
    recovery: row.recoversDisplayName ? { displayName: row.recoversDisplayName } : null,
  };
}

/**
 * The group an invitation belongs to whatever its status, so a member who reopens a link that was
 * already used can be sent to the group instead of being told to ask for a new one. Only to be
 * used for redirecting people who are members of that group already.
 */
export async function invitationGroupSlug(db: Database, token: string): Promise<string | null> {
  const [row] = await db
    .select({ slug: groups.slug })
    .from(invitations)
    .innerJoin(groups, eq(groups.id, invitations.groupId))
    .where(eq(invitations.tokenHash, hashToken(token)))
    .limit(1);
  return row?.slug ?? null;
}

/**
 * Gives the member's profile to the profile that accepted the recovery link by swapping their
 * sign-in identities. Everything that points at the member (proposals, audit, screenings) keeps
 * pointing at the same profile; the old sign-in no longer reaches it. The accepting profile is
 * kept under a retired identity rather than deleted, because it may still be referenced.
 * Runs inside the transaction of `acceptInvitation`, after the group lock.
 */
async function recoverMembership(
  tx: Database,
  invitation: InvitationRow,
  membershipId: string,
  acceptingProfileId: string,
  now: Date,
): Promise<{ groupId: string; membershipId: string }> {
  const [target] = await tx
    .select({ id: memberships.id, profileId: memberships.profileId })
    .from(memberships)
    .where(eq(memberships.id, membershipId))
    .limit(1);
  if (!target) {
    throw new DomainError("INVITATION_INVALID", "Invitation not found");
  }

  const [accepting] = await tx
    .select({
      authUserId: profiles.authUserId,
      username: profiles.username,
      authEmail: profiles.authEmail,
    })
    .from(profiles)
    .where(eq(profiles.id, acceptingProfileId))
    .limit(1);

  // The retired profile gives up the username first: it is unique and the member takes it over,
  // so the new sign-in keeps working under the name it was created with.
  await tx
    .update(profiles)
    .set({ authUserId: `retired:${acceptingProfileId}`, username: null, authEmail: null })
    .where(eq(profiles.id, acceptingProfileId));
  await tx
    .update(profiles)
    .set({
      authUserId: accepting.authUserId,
      username: accepting.username,
      authEmail: accepting.authEmail,
    })
    .where(eq(profiles.id, target.profileId));
  await tx.update(invitations).set({ consumedAt: now }).where(eq(invitations.id, invitation.id));
  await recordAudit(tx, {
    groupId: invitation.groupId,
    actorProfileId: target.profileId,
    action: "member.recovered",
    entityType: "membership",
    entityId: target.id,
    details: { invitationId: invitation.id },
  });
  return { groupId: invitation.groupId, membershipId: target.id };
}

/**
 * The conditions of a recovery, checked under the locks: whoever made the link still administers
 * every group of the profile being taken over, and the account using it belongs to no group (its
 * profile is retired, and would take its memberships with it).
 */
async function assertRecoveryStillAllowed(
  tx: Database,
  invitation: InvitationRow,
  acceptingProfileId: string,
): Promise<void> {
  const [target] = invitation.recoversMembershipId
    ? await tx
        .select({ profileId: memberships.profileId })
        .from(memberships)
        .where(eq(memberships.id, invitation.recoversMembershipId))
        .limit(1)
    : [];
  if (!target) {
    throw new DomainError("INVITATION_INVALID", "Invitation not found");
  }
  if (!invitation.createdBy) {
    throw new DomainError("RECOVERY_NOT_ALLOWED", "The member who made the link is gone");
  }
  await assertAdministersAllGroupsOf(tx, invitation.createdBy, target.profileId);

  const [other] = await tx
    .select({ id: memberships.id })
    .from(memberships)
    .where(eq(memberships.profileId, acceptingProfileId))
    .limit(1);
  if (other) {
    throw new DomainError("RECOVERY_ACCOUNT_IN_USE", "The account already belongs to a group");
  }
}

/**
 * Consumes an invitation and creates the membership atomically. The group row is locked, so the
 * member limit and the single use of the token hold under concurrent requests.
 */
export async function acceptInvitation(
  db: Database,
  input: { token: string; profileId: string },
  { now = new Date(), maxMembers = MAX_GROUP_MEMBERS }: Options & { maxMembers?: number } = {},
): Promise<{ groupId: string; membershipId: string }> {
  const tokenHash = hashToken(input.token);

  return withTransaction(db, async (tx) => {
    const [found] = await tx
      .select({
        id: invitations.id,
        groupId: invitations.groupId,
        recoversMembershipId: invitations.recoversMembershipId,
      })
      .from(invitations)
      .where(eq(invitations.tokenHash, tokenHash))
      .limit(1);
    if (!found) {
      throw new DomainError("INVITATION_INVALID", "Invitation not found");
    }

    // Profile locks first, then group locks in the order of their ids: a recovery needs every
    // group of the profile it takes over, and nothing may join or leave them meanwhile (MG-10).
    const groupsToLock = new Set([found.groupId]);
    if (found.recoversMembershipId) {
      const [recovered] = await tx
        .select({ profileId: memberships.profileId })
        .from(memberships)
        .where(eq(memberships.id, found.recoversMembershipId))
        .limit(1);
      if (!recovered) {
        throw new DomainError("INVITATION_INVALID", "Invitation not found");
      }
      await lockProfiles(tx, [input.profileId, recovered.profileId]);
      const recoveredGroups = await tx
        .select({ groupId: memberships.groupId })
        .from(memberships)
        .where(eq(memberships.profileId, recovered.profileId));
      for (const row of recoveredGroups) {
        groupsToLock.add(row.groupId);
      }
    } else {
      await lockProfiles(tx, [input.profileId]);
    }
    for (const groupId of [...groupsToLock].sort()) {
      await lockGroup(tx, groupId);
    }

    // Read again after the lock: another request may have changed it while we waited.
    const [invitation] = await tx
      .select()
      .from(invitations)
      .where(eq(invitations.id, found.id))
      .limit(1);
    // Removing a member deletes their recovery invitations, possibly while we waited.
    if (!invitation) {
      throw new DomainError("INVITATION_INVALID", "Invitation not found");
    }
    assertUsable(invitation, now);

    const [existing] = await tx
      .select({ id: memberships.id })
      .from(memberships)
      .where(
        and(eq(memberships.groupId, found.groupId), eq(memberships.profileId, input.profileId)),
      )
      .limit(1);
    if (existing) {
      throw new DomainError("ALREADY_MEMBER", "Already a member of the group");
    }

    if (invitation.recoversMembershipId) {
      await assertRecoveryStillAllowed(tx, invitation, input.profileId);
      return recoverMembership(
        tx,
        invitation,
        invitation.recoversMembershipId,
        input.profileId,
        now,
      );
    }

    const [{ total }] = await tx
      .select({ total: count() })
      .from(memberships)
      .where(eq(memberships.groupId, found.groupId));
    if (total >= maxMembers) {
      throw new DomainError("GROUP_FULL", "The group has reached its member limit", {
        limit: maxMembers,
      });
    }

    const [membership] = await tx
      .insert(memberships)
      .values({ groupId: found.groupId, profileId: input.profileId, role: "MEMBER" })
      .returning({ id: memberships.id });
    await tx.update(invitations).set({ consumedAt: now }).where(eq(invitations.id, invitation.id));
    await recordAudit(tx, {
      groupId: found.groupId,
      actorProfileId: input.profileId,
      action: "member.joined",
      entityType: "membership",
      entityId: membership.id,
      details: { invitationId: invitation.id },
    });

    return { groupId: found.groupId, membershipId: membership.id };
  });
}
