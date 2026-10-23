import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auditLogs, memberships, watchlistEntries } from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { changeMemberRole, listMembers, removeMember } from "@/services/membership-service";
import {
  addMemberProfile,
  createMovie,
  raceAgainstOpenTransaction,
  resetDb,
  setupGroup,
} from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

async function rejectionCode(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  return (error as DomainError).code;
}

async function adminCount() {
  return (await db.select().from(memberships).where(eq(memberships.role, "ADMIN"))).length;
}

async function adminMembershipId(profileId: string) {
  const [row] = await db.select().from(memberships).where(eq(memberships.profileId, profileId));
  return row.id;
}

describe("changeMemberRole", () => {
  it("promotes a member and records it", async () => {
    const { groupId, admin } = await setupGroup(db);
    const member = await addMemberProfile(db, groupId, "MEMBER");

    await changeMemberRole(db, admin, { membershipId: member.membership.id, role: "ADMIN" });

    const [row] = await db
      .select()
      .from(memberships)
      .where(eq(memberships.id, member.membership.id));
    expect(row.role).toBe("ADMIN");
    const logs = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, "member.role_changed"));
    expect(logs[0].details).toEqual({ from: "MEMBER", to: "ADMIN" });
  });

  it("refuses to demote the last administrator", async () => {
    const { admin } = await setupGroup(db);
    const own = await adminMembershipId(admin.profileId);
    expect(
      await rejectionCode(changeMemberRole(db, admin, { membershipId: own, role: "MEMBER" })),
    ).toBe("LAST_ADMIN");
    expect(await adminCount()).toBe(1);
  });

  it("allows demoting an administrator while another one remains", async () => {
    const { groupId, admin } = await setupGroup(db);
    const second = await addMemberProfile(db, groupId, "ADMIN");

    await changeMemberRole(db, admin, { membershipId: second.membership.id, role: "MEMBER" });
    expect(await adminCount()).toBe(1);

    const own = await adminMembershipId(admin.profileId);
    expect(
      await rejectionCode(changeMemberRole(db, admin, { membershipId: own, role: "MEMBER" })),
    ).toBe("LAST_ADMIN");
  });

  it("is reserved to administrators", async () => {
    const { groupId } = await setupGroup(db);
    const member = await addMemberProfile(db, groupId, "MEMBER");
    const other = await addMemberProfile(db, groupId, "MEMBER");
    expect(
      await rejectionCode(
        changeMemberRole(db, member.actor, { membershipId: other.membership.id, role: "ADMIN" }),
      ),
    ).toBe("FORBIDDEN");
    expect(
      await rejectionCode(
        changeMemberRole(db, member.actor, { membershipId: member.membership.id, role: "ADMIN" }),
      ),
    ).toBe("FORBIDDEN");
  });

  it("reports an unknown membership", async () => {
    const { admin } = await setupGroup(db);
    expect(
      await rejectionCode(
        changeMemberRole(db, admin, { membershipId: crypto.randomUUID(), role: "ADMIN" }),
      ),
    ).toBe("NOT_FOUND");
  });

  it("keeps at least one administrator when two demote each other at the same time", async () => {
    const { groupId, admin } = await setupGroup(db);
    const second = await addMemberProfile(db, groupId, "ADMIN");
    const firstMembership = await adminMembershipId(admin.profileId);

    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await changeMemberRole(tx, admin, { membershipId: second.membership.id, role: "MEMBER" });
      },
      () => changeMemberRole(db, second.actor, { membershipId: firstMembership, role: "MEMBER" }),
    );

    expect(outcome.ok).toBe(false);
    expect(await adminCount()).toBe(1);
  });
});

describe("removeMember", () => {
  it("removes the member together with their proposals", async () => {
    const { groupId, admin } = await setupGroup(db);
    const marco = await addMemberProfile(db, groupId, "MEMBER", "Marco");
    const anna = await addMemberProfile(db, groupId, "MEMBER", "Anna");
    const movie = await createMovie(db);
    await db.insert(watchlistEntries).values([
      { groupId, profileId: marco.profile.id, movieId: movie.id },
      { groupId, profileId: anna.profile.id, movieId: movie.id },
    ]);

    await removeMember(db, admin, { membershipId: marco.membership.id });

    expect(
      await db.select().from(memberships).where(eq(memberships.id, marco.membership.id)),
    ).toHaveLength(0);
    const entries = await db.select().from(watchlistEntries);
    expect(entries).toHaveLength(1);
    expect(entries[0].profileId).toBe(anna.profile.id);
    const logs = await db.select().from(auditLogs).where(eq(auditLogs.action, "member.removed"));
    expect(logs).toHaveLength(1);
  });

  it("refuses to remove the last administrator, even themselves", async () => {
    const { admin } = await setupGroup(db);
    const own = await adminMembershipId(admin.profileId);
    expect(await rejectionCode(removeMember(db, admin, { membershipId: own }))).toBe("LAST_ADMIN");
    expect(await adminCount()).toBe(1);
  });

  it("lets an administrator leave when another one remains", async () => {
    const { groupId, admin } = await setupGroup(db);
    await addMemberProfile(db, groupId, "ADMIN");
    await removeMember(db, admin, { membershipId: await adminMembershipId(admin.profileId) });
    expect(await adminCount()).toBe(1);
  });

  it("is reserved to administrators", async () => {
    const { groupId } = await setupGroup(db);
    const member = await addMemberProfile(db, groupId, "MEMBER");
    const other = await addMemberProfile(db, groupId, "MEMBER");
    expect(
      await rejectionCode(removeMember(db, member.actor, { membershipId: other.membership.id })),
    ).toBe("FORBIDDEN");
  });

  it("keeps at least one administrator when two remove each other at the same time", async () => {
    const { groupId, admin } = await setupGroup(db);
    const second = await addMemberProfile(db, groupId, "ADMIN");
    const firstMembership = await adminMembershipId(admin.profileId);

    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await removeMember(tx, admin, { membershipId: second.membership.id });
      },
      () => removeMember(db, second.actor, { membershipId: firstMembership }),
    );

    expect(outcome.ok).toBe(false);
    expect(await adminCount()).toBe(1);
  });
});

describe("listMembers", () => {
  it("lists the members for any member and refuses outsiders", async () => {
    const { groupId } = await setupGroup(db);
    const member = await addMemberProfile(db, groupId, "MEMBER", "Marco");
    const list = await listMembers(db, member.actor);
    expect(list.map((m) => m.displayName).sort()).toEqual(["Admin", "Marco"]);

    const outsider = { groupId, profileId: crypto.randomUUID() };
    expect(await rejectionCode(listMembers(db, outsider))).toBe("NOT_A_MEMBER");
  });
});
