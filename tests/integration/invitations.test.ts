import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auditLogs, invitations, memberships, profiles, watchlistEntries } from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { hashToken } from "@/lib/security/tokens";
import {
  acceptInvitation,
  createInvitation,
  createRecoveryInvitation,
  invitationGroupSlug,
  listInvitations,
  previewInvitation,
  revokeInvitation,
} from "@/services/invitation-service";
import { removeMember } from "@/services/membership-service";
import {
  addMemberProfile,
  createMovie,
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

  it("takes the installation's member limit when one is given", async () => {
    const { groupId, admin } = await setupGroup(db);
    await addMemberProfile(db, groupId);
    const { token } = await createInvitation(db, admin);
    const profile = await createProfile(db);
    const accept = acceptInvitation(db, { token, profileId: profile.id }, { maxMembers: 2 });
    expect(await rejectionCode(accept)).toBe("GROUP_FULL");
    expect(await memberCount()).toBe(2);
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
    expect(await previewInvitation(db, token)).toEqual({
      groupName: "Friends",
      slug: expect.stringMatching(/^[a-z2-9]{8}$/),
      recovery: null,
    });
    expect(await rejectionCode(previewInvitation(db, "y".repeat(43)))).toBe("INVITATION_INVALID");

    await revokeInvitation(db, admin, id);
    expect(await rejectionCode(previewInvitation(db, token))).toBe("INVITATION_REVOKED");
  });
});

describe("invitationGroupSlug", () => {
  it("finds the group of an invitation in any status, and nothing for an unknown token", async () => {
    const { admin } = await setupGroup(db);
    const { token, id } = await createInvitation(db, admin);
    const { slug } = await previewInvitation(db, token);
    expect(await invitationGroupSlug(db, token)).toBe(slug);
    await revokeInvitation(db, admin, id);
    expect(await invitationGroupSlug(db, token)).toBe(slug);
    expect(await invitationGroupSlug(db, "y".repeat(43))).toBeNull();
  });
});

describe("recovery invitations", () => {
  async function setupRecovery() {
    const { groupId, admin } = await setupGroup(db);
    const lost = await addMemberProfile(db, groupId, "MEMBER", "Lost");
    const movie = await createMovie(db);
    await db
      .insert(watchlistEntries)
      .values({ groupId, profileId: lost.profile.id, movieId: movie.id });
    const recovery = await createRecoveryInvitation(db, admin, {
      membershipId: lost.membership.id,
    });
    const newAccount = await createProfile(db, "New sign-in");
    return { groupId, admin, lost, movie, recovery, newAccount };
  }

  it("expires in 24 hours, stores only the hash and keeps the token out of the audit log", async () => {
    const { admin } = await setupGroup(db);
    const lost = await addMemberProfile(db, admin.groupId);
    const now = new Date("2026-03-01T10:00:00Z");
    const { token, id, expiresAt } = await createRecoveryInvitation(
      db,
      admin,
      { membershipId: lost.membership.id },
      { now },
    );

    expect(expiresAt.getTime()).toBe(now.getTime() + DAY);
    const [row] = await db.select().from(invitations).where(eq(invitations.id, id));
    expect(row.tokenHash).toBe(hashToken(token));
    expect(row.recoversMembershipId).toBe(lost.membership.id);
    const logs = await db.select().from(auditLogs);
    expect(JSON.stringify(logs)).not.toContain(token);
    expect(logs.map((l) => l.action)).toContain("member.recovery_created");
  });

  it("is reserved to administrators and only for another member of the group", async () => {
    const { groupId, admin } = await setupGroup(db);
    const member = await addMemberProfile(db, groupId);
    const other = await addMemberProfile(db, groupId);
    const adminMembership = await db
      .select()
      .from(memberships)
      .where(eq(memberships.profileId, admin.profileId));

    expect(
      await rejectionCode(
        createRecoveryInvitation(db, member.actor, { membershipId: other.membership.id }),
      ),
    ).toBe("FORBIDDEN");
    expect(
      await rejectionCode(
        createRecoveryInvitation(db, admin, { membershipId: adminMembership[0].id }),
      ),
    ).toBe("FORBIDDEN");
    expect(
      await rejectionCode(
        createRecoveryInvitation(db, admin, { membershipId: crypto.randomUUID() }),
      ),
    ).toBe("NOT_FOUND");
  });

  it("hands the member's profile to the new sign-in and keeps role and proposals", async () => {
    const { groupId, lost, movie, recovery, newAccount } = await setupRecovery();
    const [before] = await db.select().from(profiles).where(eq(profiles.id, newAccount.id));

    const result = await acceptInvitation(db, {
      token: recovery.token,
      profileId: newAccount.id,
    });

    expect(result).toEqual({ groupId, membershipId: lost.membership.id });
    const [recovered] = await db.select().from(profiles).where(eq(profiles.id, lost.profile.id));
    expect(recovered.authUserId).toBe(before.authUserId);
    expect(recovered.displayName).toBe("Lost");
    const [retired] = await db.select().from(profiles).where(eq(profiles.id, newAccount.id));
    expect(retired.authUserId).not.toBe(before.authUserId);
    expect(await db.select().from(watchlistEntries)).toEqual([
      expect.objectContaining({ profileId: lost.profile.id, movieId: movie.id }),
    ]);
    expect(await memberCount()).toBe(2);
    const actions = (await db.select().from(auditLogs)).map((l) => l.action);
    expect(actions).toContain("member.recovered");
    expect(actions).not.toContain("member.joined");
  });

  it("moves the username and sign-in address of the new account onto the member", async () => {
    const { lost, recovery, newAccount } = await setupRecovery();
    await db
      .update(profiles)
      .set({ username: "marco", authEmail: "marco@example.com" })
      .where(eq(profiles.id, lost.profile.id));
    await db
      .update(profiles)
      .set({ username: "marco2", authEmail: "marco2@utenti.movie-night.invalid" })
      .where(eq(profiles.id, newAccount.id));

    await acceptInvitation(db, { token: recovery.token, profileId: newAccount.id });

    const [recovered] = await db.select().from(profiles).where(eq(profiles.id, lost.profile.id));
    expect(recovered).toMatchObject({
      username: "marco2",
      authEmail: "marco2@utenti.movie-night.invalid",
    });
    const [retired] = await db.select().from(profiles).where(eq(profiles.id, newAccount.id));
    expect(retired).toMatchObject({ username: null, authEmail: null });
  });

  it("works even when the new sign-in is a former member with history", async () => {
    const { groupId, lost, recovery } = await setupRecovery();
    const former = await addMemberProfile(db, groupId, "MEMBER", "Former");
    // An invitation created by the former member keeps their profile referenced (restrict).
    await db.insert(invitations).values({
      groupId,
      tokenHash: "old",
      createdBy: former.profile.id,
      expiresAt: new Date(),
    });
    await db.delete(memberships).where(eq(memberships.id, former.membership.id));

    await acceptInvitation(db, { token: recovery.token, profileId: former.profile.id });
    const [recovered] = await db.select().from(profiles).where(eq(profiles.id, lost.profile.id));
    expect(recovered.authUserId).toBe(former.profile.authUserId);
  });

  it("cannot be used twice and does not replace a seat", async () => {
    const { recovery, newAccount } = await setupRecovery();
    const second = await createProfile(db, "Second");
    await acceptInvitation(db, { token: recovery.token, profileId: newAccount.id });
    expect(
      await rejectionCode(acceptInvitation(db, { token: recovery.token, profileId: second.id })),
    ).toBe("INVITATION_USED");
  });

  it("works when the group is full, because no seat is added", async () => {
    const { groupId, recovery, newAccount } = await setupRecovery();
    for (let i = 0; i < 6; i++) await addMemberProfile(db, groupId);
    expect(await memberCount()).toBe(8);
    await acceptInvitation(db, { token: recovery.token, profileId: newAccount.id });
    expect(await memberCount()).toBe(8);
  });

  it("refuses the member's own current account and an existing member", async () => {
    const { lost, admin, recovery } = await setupRecovery();
    expect(
      await rejectionCode(
        acceptInvitation(db, { token: recovery.token, profileId: lost.profile.id }),
      ),
    ).toBe("ALREADY_MEMBER");
    expect(
      await rejectionCode(
        acceptInvitation(db, { token: recovery.token, profileId: admin.profileId }),
      ),
    ).toBe("ALREADY_MEMBER");
  });

  it("revokes the previous recovery link when a new one is created", async () => {
    const { admin, lost, recovery, newAccount } = await setupRecovery();
    const next = await createRecoveryInvitation(db, admin, { membershipId: lost.membership.id });

    expect(
      await rejectionCode(
        acceptInvitation(db, { token: recovery.token, profileId: newAccount.id }),
      ),
    ).toBe("INVITATION_REVOKED");
    await acceptInvitation(db, { token: next.token, profileId: newAccount.id });
  });

  it("stops working when the member is removed", async () => {
    const { lost, recovery, newAccount } = await setupRecovery();
    await db.delete(memberships).where(eq(memberships.id, lost.membership.id));
    expect(
      await rejectionCode(
        acceptInvitation(db, { token: recovery.token, profileId: newAccount.id }),
      ),
    ).toBe("INVITATION_INVALID");
  });

  it("is shown in the preview and in the list with the member's name", async () => {
    const { admin, recovery } = await setupRecovery();
    expect(await previewInvitation(db, recovery.token)).toEqual({
      groupName: "Friends",
      slug: expect.stringMatching(/^[a-z2-9]{8}$/),
      recovery: { displayName: "Lost" },
    });
    const [item] = await listInvitations(db, admin);
    expect(item.recoversDisplayName).toBe("Lost");
  });

  it("lets a single-use recovery link win only once under concurrency", async () => {
    const { recovery, newAccount } = await setupRecovery();
    const rival = await createProfile(db, "Rival");

    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await acceptInvitation(tx, { token: recovery.token, profileId: rival.id });
      },
      () => acceptInvitation(db, { token: recovery.token, profileId: newAccount.id }),
    );

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("INVITATION_USED");
  });

  it("waits for a member removal in progress instead of recovering a removed member", async () => {
    const { admin, lost, recovery, newAccount } = await setupRecovery();
    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await removeMember(tx, admin, { membershipId: lost.membership.id });
      },
      () => acceptInvitation(db, { token: recovery.token, profileId: newAccount.id }),
    );

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("INVITATION_INVALID");
  });
});
