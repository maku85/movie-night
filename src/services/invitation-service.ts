import { and, count, desc, eq, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  DEFAULT_INVITATION_DAYS,
  MAX_GROUP_MEMBERS,
  RECOVERY_INVITATION_HOURS,
} from "@/lib/constants";
import { groups, invitations, memberships, profiles } from "@/lib/db/schema";
import { lockGroup, withTransaction } from "@/lib/db/transaction";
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
 * Consumes an invitation and creates the membership atomically. The group row is locked, so the
 * member limit and the single use of the token hold under concurrent requests.
 */
export async function acceptInvitation(
  db: Database,
  input: { token: string; profileId: string },
  { now = new Date() }: Options = {},
): Promise<{ groupId: string; membershipId: string }> {
  const tokenHash = hashToken(input.token);

  return withTransaction(db, async (tx) => {
    const [found] = await tx
      .select({ id: invitations.id, groupId: invitations.groupId })
      .from(invitations)
      .where(eq(invitations.tokenHash, tokenHash))
      .limit(1);
    if (!found) {
      throw new DomainError("INVITATION_INVALID", "Invitation not found");
    }

    await lockGroup(tx, found.groupId);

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
    if (total >= MAX_GROUP_MEMBERS) {
      throw new DomainError("GROUP_FULL", "The group has reached its member limit", {
        limit: MAX_GROUP_MEMBERS,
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
