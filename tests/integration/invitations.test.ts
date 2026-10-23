import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auditLogs, invitations, memberships } from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { hashToken } from "@/lib/security/tokens";
import {
  acceptInvitation,
  createInvitation,
  listInvitations,
  previewInvitation,
  revokeInvitation,
} from "@/services/invitation-service";
import {
  addMemberProfile,
  createProfile,
  raceAgainstOpenTransaction,
  resetDb,
  setupGroup,
} from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

const DAY = 24 * 60 * 60 * 1000;

async function rejectionCode(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  return (error as DomainError).code;
}

async function memberCount() {
  return (await db.select().from(memberships)).length;
}

describe("createInvitation", () => {
  it("stores only the hash of the token and expires in seven days by default", async () => {
    const { admin } = await setupGroup(db);
    const now = new Date("2026-03-01T10:00:00Z");
    const { token, expiresAt, id } = await createInvitation(db, admin, {}, { now });

    expect(expiresAt.getTime()).toBe(now.getTime() + 7 * DAY);
    const [row] = await db.select().from(invitations).where(eq(invitations.id, id));
    expect(row.tokenHash).toBe(hashToken(token));
    expect(row.tokenHash).not.toBe(token);
    expect(token.length).toBeGreaterThanOrEqual(43);
  });

  it("never writes the token to the audit log", async () => {
    const { admin } = await setupGroup(db);
    const { token } = await createInvitation(db, admin);
    const logs = await db.select().from(auditLogs);
    expect(JSON.stringify(logs)).not.toContain(token);
    expect(logs.map((l) => l.action)).toContain("invitation.created");
  });

  it("generates a different token every time", async () => {
    const { admin } = await setupGroup(db);
    const tokens = await Promise.all(Array.from({ length: 5 }, () => createInvitation(db, admin)));
    expect(new Set(tokens.map((t) => t.token)).size).toBe(5);
  });

  it("is reserved to administrators", async () => {
    const { groupId } = await setupGroup(db);
    const member = await addMemberProfile(db, groupId, "MEMBER");
    expect(await rejectionCode(createInvitation(db, member.actor))).toBe("FORBIDDEN");

    const stranger = await createProfile(db);
    expect(await rejectionCode(createInvitation(db, { groupId, profileId: stranger.id }))).toBe(
      "NOT_A_MEMBER",
    );
  });
});

describe("acceptInvitation", () => {
  it("creates a MEMBER membership and consumes the invitation", async () => {
    const { groupId, admin } = await setupGroup(db);
    const { token, id } = await createInvitation(db, admin);
    const newcomer = await createProfile(db, "Newcomer");

    const result = await acceptInvitation(db, { token, profileId: newcomer.id });

    expect(result.groupId).toBe(groupId);
    const [membership] = await db
      .select()
      .from(memberships)
      .where(eq(memberships.id, result.membershipId));
    expect(membership).toMatchObject({ profileId: newcomer.id, role: "MEMBER" });
    const [invitation] = await db.select().from(invitations).where(eq(invitations.id, id));
    expect(invitation.consumedAt).not.toBeNull();
  });

  it("cannot be used twice", async () => {
    const { admin } = await setupGroup(db);
    const { token } = await createInvitation(db, admin);
    const first = await createProfile(db);
    const second = await createProfile(db);

    await acceptInvitation(db, { token, profileId: first.id });
    expect(await rejectionCode(acceptInvitation(db, { token, profileId: second.id }))).toBe(
      "INVITATION_USED",
    );
    expect(await memberCount()).toBe(2);
  });

  it("rejects an unknown token", async () => {
    await setupGroup(db);
    const profile = await createProfile(db);
    expect(
      await rejectionCode(acceptInvitation(db, { token: "x".repeat(43), profileId: profile.id })),
    ).toBe("INVITATION_INVALID");
  });

  it("rejects an expired invitation, including at the exact expiry instant", async () => {
    const { admin } = await setupGroup(db);
    const now = new Date("2026-03-01T10:00:00Z");
    const { token, expiresAt } = await createInvitation(db, admin, {}, { now });
    const profile = await createProfile(db);

    expect(
      await rejectionCode(
        acceptInvitation(db, { token, profileId: profile.id }, { now: expiresAt }),
      ),
    ).toBe("INVITATION_EXPIRED");
    expect(
      await rejectionCode(
        acceptInvitation(
          db,
          { token, profileId: profile.id },
          { now: new Date(now.getTime() + 8 * DAY) },
        ),
      ),
    ).toBe("INVITATION_EXPIRED");

    await acceptInvitation(
      db,
      { token, profileId: profile.id },
      { now: new Date(expiresAt.getTime() - 1000) },
    );
  });

  it("rejects a revoked invitation", async () => {
    const { admin } = await setupGroup(db);
    const { token, id } = await createInvitation(db, admin);
    await revokeInvitation(db, admin, id);
    const profile = await createProfile(db);
    expect(await rejectionCode(acceptInvitation(db, { token, profileId: profile.id }))).toBe(
      "INVITATION_REVOKED",
    );
  });

  it("does not create a duplicate membership and keeps the invitation usable", async () => {
    const { admin } = await setupGroup(db);
    const { token, id } = await createInvitation(db, admin);

    expect(await rejectionCode(acceptInvitation(db, { token, profileId: admin.profileId }))).toBe(
      "ALREADY_MEMBER",
    );
    const [invitation] = await db.select().from(invitations).where(eq(invitations.id, id));
    expect(invitation.consumedAt).toBeNull();
  });

  it("refuses the ninth member and keeps the invitation unused", async () => {
    const { groupId, admin } = await setupGroup(db);
    for (let i = 0; i < 7; i++) await addMemberProfile(db, groupId);
    expect(await memberCount()).toBe(8);

    const { token, id } = await createInvitation(db, admin);
    const profile = await createProfile(db);
    expect(await rejectionCode(acceptInvitation(db, { token, profileId: profile.id }))).toBe(
      "GROUP_FULL",
    );
    expect(await memberCount()).toBe(8);
    const [invitation] = await db.select().from(invitations).where(eq(invitations.id, id));
    expect(invitation.consumedAt).toBeNull();
  });

  it("accepts the eighth member", async () => {
    const { groupId, admin } = await setupGroup(db);
    for (let i = 0; i < 6; i++) await addMemberProfile(db, groupId);
    const { token } = await createInvitation(db, admin);
    const profile = await createProfile(db);
    await acceptInvitation(db, { token, profileId: profile.id });
    expect(await memberCount()).toBe(8);
  });

  it("writes an audit entry for the new member", async () => {
    const { admin } = await setupGroup(db);
    const { token } = await createInvitation(db, admin);
    const profile = await createProfile(db);
    await acceptInvitation(db, { token, profileId: profile.id });
    const actions = (await db.select().from(auditLogs)).map((l) => l.action);
    expect(actions).toContain("member.joined");
  });
});

describe("concurrent acceptance", () => {
  it("never exceeds eight members when the last seat is taken meanwhile", async () => {
    const { groupId, admin } = await setupGroup(db);
    for (let i = 0; i < 6; i++) await addMemberProfile(db, groupId);
    expect(await memberCount()).toBe(7);
    const { token } = await createInvitation(db, admin);
    const newcomer = await createProfile(db, "Newcomer");
    const rival = await createProfile(db, "Rival");

    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        const { token: other } = await createInvitation(tx, admin);
        await acceptInvitation(tx, { token: other, profileId: rival.id });
      },
      () => acceptInvitation(db, { token, profileId: newcomer.id }),
    );

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("GROUP_FULL");
    expect(await memberCount()).toBe(8);
  });

  it("lets a single-use token create only one membership", async () => {
    const { admin } = await setupGroup(db);
    const { token } = await createInvitation(db, admin);
    const first = await createProfile(db, "First");
    const second = await createProfile(db, "Second");

    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await acceptInvitation(tx, { token, profileId: first.id });
      },
      () => acceptInvitation(db, { token, profileId: second.id }),
    );

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("INVITATION_USED");
    expect(await memberCount()).toBe(2);
  });

  it("lets exactly one of several simultaneous acceptances win when one seat is left", async () => {
    const { groupId, admin } = await setupGroup(db);
    for (let i = 0; i < 6; i++) await addMemberProfile(db, groupId);
    const invites = await Promise.all(Array.from({ length: 4 }, () => createInvitation(db, admin)));
    const profiles = await Promise.all(invites.map((_, i) => createProfile(db, `P${i}`)));

    const results = await Promise.allSettled(
      invites.map((invite, i) =>
        acceptInvitation(db, { token: invite.token, profileId: profiles[i].id }),
      ),
    );

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await memberCount()).toBe(8);
  });
});

describe("revokeInvitation and listInvitations", () => {
  it("revokes pending invitations, repeatedly, but not used ones", async () => {
    const { admin } = await setupGroup(db);
    const pending = await createInvitation(db, admin);
    await revokeInvitation(db, admin, pending.id);
    await revokeInvitation(db, admin, pending.id);

    const used = await createInvitation(db, admin);
    const profile = await createProfile(db);
    await acceptInvitation(db, { token: used.token, profileId: profile.id });
    expect(await rejectionCode(revokeInvitation(db, admin, used.id))).toBe("INVITATION_USED");
  });

  it("is reserved to administrators", async () => {
    const { groupId, admin } = await setupGroup(db);
    const { id } = await createInvitation(db, admin);
    const member = await addMemberProfile(db, groupId);
    expect(await rejectionCode(revokeInvitation(db, member.actor, id))).toBe("FORBIDDEN");
    expect(await rejectionCode(listInvitations(db, member.actor))).toBe("FORBIDDEN");
  });

  it("lists every status without exposing tokens", async () => {
    const { admin } = await setupGroup(db);
    const now = new Date("2026-03-01T10:00:00Z");
    await createInvitation(db, admin, {}, { now });
    const revoked = await createInvitation(db, admin, {}, { now });
    await revokeInvitation(db, admin, revoked.id);

    const list = await listInvitations(db, admin, { now: new Date(now.getTime() + 8 * DAY) });
    expect(list.map((i) => i.status).sort()).toEqual(["EXPIRED", "REVOKED"]);
    expect(JSON.stringify(list)).not.toContain("token");
  });
});

describe("previewInvitation", () => {
  it("shows the group name for a usable invitation and the reason otherwise", async () => {
    const { admin } = await setupGroup(db);
    const { token, id } = await createInvitation(db, admin);
    expect(await previewInvitation(db, token)).toEqual({ groupName: "Friends" });
    expect(await rejectionCode(previewInvitation(db, "y".repeat(43)))).toBe("INVITATION_INVALID");

    await revokeInvitation(db, admin, id);
    expect(await rejectionCode(previewInvitation(db, token))).toBe("INVITATION_REVOKED");
  });
});
