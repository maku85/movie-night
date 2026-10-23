import { and, count, desc, eq } from "drizzle-orm";
import { DEFAULT_INVITATION_DAYS, MAX_GROUP_MEMBERS } from "@/lib/constants";
import { groups, invitations, memberships, profiles } from "@/lib/db/schema";
import { lockGroup, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { generateToken, hashToken } from "@/lib/security/tokens";
import { recordAudit } from "./audit-service";
import { type Actor, assertAdmin } from "./authorization";

const DAY_MS = 24 * 60 * 60 * 1000;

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

export type InvitationSummary = {
  id: string;
  status: InvitationStatus;
  createdByName: string;
  createdAt: Date;
  expiresAt: Date;
};

export async function listInvitations(
  db: Database,
  actor: Actor,
  { now = new Date() }: Options = {},
): Promise<InvitationSummary[]> {
  await assertAdmin(db, actor);
  const rows = await db
    .select({ invitation: invitations, createdByName: profiles.displayName })
    .from(invitations)
    .innerJoin(profiles, eq(profiles.id, invitations.createdBy))
    .where(eq(invitations.groupId, actor.groupId))
    .orderBy(desc(invitations.createdAt));
  return rows.map(({ invitation, createdByName }) => ({
    id: invitation.id,
    status: invitationStatus(invitation, now),
    createdByName,
    createdAt: invitation.createdAt,
    expiresAt: invitation.expiresAt,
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

export type InvitationPreview = { groupName: string };

/** Public check used by the invitation page. Throws the reason an invitation cannot be used. */
export async function previewInvitation(
  db: Database,
  token: string,
  { now = new Date() }: Options = {},
): Promise<InvitationPreview> {
  const [row] = await db
    .select({ invitation: invitations, groupName: groups.name })
    .from(invitations)
    .innerJoin(groups, eq(groups.id, invitations.groupId))
    .where(eq(invitations.tokenHash, hashToken(token)))
    .limit(1);
  if (!row) {
    throw new DomainError("INVITATION_INVALID", "Invitation not found");
  }
  assertUsable(row.invitation, now);
  return { groupName: row.groupName };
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
