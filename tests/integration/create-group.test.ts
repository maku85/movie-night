import { and, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auditLogs, groupSettings, groups, memberships } from "@/lib/db/schema";
import { lockProfileGroups } from "@/lib/db/transaction";
import { DomainError } from "@/lib/errors";
import { listMemberships } from "@/services/access-service";
import { createGroup, MAX_CREATED_GROUPS, renameGroup } from "@/services/group-service";
import {
  addMember,
  createProfile,
  createGroup as insertGroup,
  raceAgainstOpenTransaction,
  resetDb,
} from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

async function codeOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  return (error as DomainError).code;
}

/** A profile that administers the group "Origin" (made by the setup, so not counted). */
async function adminOfOrigin() {
  const origin = await insertGroup(db, "Origin");
  const profile = await createProfile(db, "Anna");
  await addMember(db, origin.id, profile.id, "ADMIN");
  return { origin, profile, actor: { profileId: profile.id } };
}

describe("createGroup", () => {
  it("makes the group, its settings, the creator as admin and an audit entry", async () => {
    const { profile, actor } = await adminOfOrigin();
    const created = await createGroup(db, actor, { name: "  Cineforum  " });

    expect(created).toMatchObject({ name: "Cineforum" });
    expect(created.slug).toMatch(/^[a-z2-9]{8}$/);
    const [group] = await db.select().from(groups).where(eq(groups.id, created.groupId));
    expect(group.createdByProfileId).toBe(profile.id);
    const [settings] = await db
      .select()
      .from(groupSettings)
      .where(eq(groupSettings.groupId, created.groupId));
    expect(settings).toMatchObject({ countryCode: "IT", selectionMethod: "WEIGHTED" });
    expect((await listMemberships(db, profile.id)).map((m) => [m.slug, m.role]).sort()).toEqual(
      [
        [created.slug, "ADMIN"],
        ["origin", "ADMIN"],
      ].sort(),
    );
    const audit = await db.select().from(auditLogs).where(eq(auditLogs.groupId, created.groupId));
    expect(audit).toMatchObject([
      { action: "group.created", actorProfileId: profile.id, entityId: created.groupId },
    ]);
  });

  it("is for administrators only", async () => {
    const origin = await insertGroup(db, "Origin");
    const member = await createProfile(db, "Marco");
    await addMember(db, origin.id, member.id, "MEMBER");
    const nobody = await createProfile(db, "Nobody");

    expect(await codeOf(createGroup(db, { profileId: member.id }, { name: "Mine" }))).toBe(
      "FORBIDDEN",
    );
    expect(await codeOf(createGroup(db, { profileId: nobody.id }, { name: "Mine" }))).toBe(
      "FORBIDDEN",
    );
    expect(await db.select().from(groups)).toHaveLength(1);
  });

  it("an admin of another group's role is not enough once they only are a member of it", async () => {
    const { origin, profile, actor } = await adminOfOrigin();
    const other = await createProfile(db, "Other");
    await addMember(db, origin.id, other.id, "ADMIN");
    // Anna steps down; she can no longer create.
    await db
      .update(memberships)
      .set({ role: "MEMBER" })
      .where(and(eq(memberships.groupId, origin.id), eq(memberships.profileId, profile.id)));
    expect(await codeOf(createGroup(db, actor, { name: "Mine" }))).toBe("FORBIDDEN");
  });

  it("refuses an empty or too long name", async () => {
    const { actor } = await adminOfOrigin();
    expect(await codeOf(createGroup(db, actor, { name: "   " }))).toBe("VALIDATION_ERROR");
    expect(await codeOf(createGroup(db, actor, { name: "x".repeat(121) }))).toBe(
      "VALIDATION_ERROR",
    );
  });

  it("allows the same name twice, each group with its own address code (MG-4)", async () => {
    const { actor } = await adminOfOrigin();
    const first = await createGroup(db, actor, { name: "Cineforum" });
    const second = await createGroup(db, actor, { name: "Cineforum" });

    expect(first.slug).not.toBe(second.slug);
    expect(first.slug).not.toContain("cineforum");
    const names = (await db.select({ name: groups.name }).from(groups)).map((g) => g.name);
    expect(names.filter((name) => name === "Cineforum")).toHaveLength(2);
  });

  it("tries another code when the first one is taken", async () => {
    const { actor } = await adminOfOrigin();
    const taken = await createGroup(db, actor, { name: "Club" });
    const codes = [taken.slug, "bbbbbbbb"];
    const next = await createGroup(
      db,
      actor,
      { name: "Club" },
      { code: () => codes.shift() ?? "" },
    );
    expect(next.slug).toBe("bbbbbbbb");
  });

  it("keeps the address when the group is renamed", async () => {
    const { actor } = await adminOfOrigin();
    const created = await createGroup(db, actor, { name: "Old name" });
    await renameGroup(
      db,
      { groupId: created.groupId, profileId: actor.profileId },
      { name: "New" },
    );
    const [row] = await db
      .select({ slug: groups.slug })
      .from(groups)
      .where(eq(groups.id, created.groupId));
    expect(row.slug).toBe(created.slug);
  });

  it("stops at five groups created by the same profile; the first group does not count", async () => {
    const { actor } = await adminOfOrigin();
    for (let n = 1; n <= MAX_CREATED_GROUPS; n++) {
      await createGroup(db, actor, { name: `Group ${n}` });
    }
    const error = await createGroup(db, actor, { name: "One too many" }).catch((e) => e);
    expect(error).toMatchObject({ code: "GROUP_LIMIT_REACHED", details: { limit: 5 } });
    expect(await db.select().from(groups)).toHaveLength(1 + MAX_CREATED_GROUPS);
  });

  it("takes the installation's limit and starting settings when given", async () => {
    const { actor } = await adminOfOrigin();
    const options = { maxCreated: 1, settings: { countryCode: "ES", timezone: "Europe/Madrid" } };
    const created = await createGroup(db, actor, { name: "Madrid" }, options);
    const [settings] = await db
      .select()
      .from(groupSettings)
      .where(eq(groupSettings.groupId, created.groupId));
    expect(settings).toMatchObject({ countryCode: "ES", timezone: "Europe/Madrid" });
    const error = await createGroup(db, actor, { name: "Again" }, options).catch((e) => e);
    expect(error).toMatchObject({ code: "GROUP_LIMIT_REACHED", details: { limit: 1 } });
  });

  it("counts per creator, not per group", async () => {
    const a = await adminOfOrigin();
    const b = await createProfile(db, "Bea");
    await addMember(db, a.origin.id, b.id, "ADMIN");
    for (let n = 1; n <= MAX_CREATED_GROUPS; n++) {
      await createGroup(db, a.actor, { name: `Group ${n}` });
    }
    await expect(createGroup(db, { profileId: b.id }, { name: "Bea's" })).resolves.toBeDefined();
  });

  it("two creations at the fifth place: one gets in, the other is refused (the profile's lock)", async () => {
    const { profile, actor } = await adminOfOrigin();
    for (let n = 1; n < MAX_CREATED_GROUPS; n++) {
      await createGroup(db, actor, { name: `Group ${n}` });
    }

    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        // The first request is in the middle of creating the fifth group.
        await lockProfileGroups(tx, profile.id);
        await tx.insert(groups).values({
          name: "Fifth",
          slug: "fifth",
          createdByProfileId: profile.id,
        });
      },
      () => createGroup(db, actor, { name: "Sixth" }),
    );

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("GROUP_LIMIT_REACHED");
    expect(await db.select().from(groups)).toHaveLength(1 + MAX_CREATED_GROUPS);
  });
});
