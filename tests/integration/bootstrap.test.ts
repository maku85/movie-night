import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auditLogs, groupSettings, groups, memberships, profiles } from "@/lib/db/schema";
import { lockBootstrap } from "@/lib/db/transaction";
import { BootstrapAlreadyCompletedError, bootstrapGroup } from "@/services/bootstrap-service";
import { createProfile, resetDb } from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

const input = { authUserId: "auth-first", displayName: "Paolo", groupName: "Cinema Club" };

describe("bootstrapGroup", () => {
  it("starts the group with the installation's country and time zone when given", async () => {
    await bootstrapGroup(db, input, { settings: { countryCode: "PT", timezone: "Europe/Lisbon" } });
    const [settings] = await db.select().from(groupSettings);
    expect(settings).toMatchObject({ countryCode: "PT", timezone: "Europe/Lisbon" });
  });

  it("creates the group, its default settings and the first admin", async () => {
    const result = await bootstrapGroup(db, input);

    const [group] = await db.select().from(groups);
    expect(group).toMatchObject({ id: result.groupId, name: "Cinema Club" });
    expect(group.slug).toMatch(/^[a-z2-9]{8}$/);

    const [settings] = await db.select().from(groupSettings);
    expect(settings).toMatchObject({
      groupId: group.id,
      selectionMethod: "WEIGHTED",
      timezone: "Europe/Rome",
      countryCode: "IT",
      includeRentals: false,
      updatedBy: result.profileId,
    });

    const members = await db.select().from(memberships);
    expect(members).toHaveLength(1);
    expect(members[0]).toMatchObject({
      groupId: group.id,
      profileId: result.profileId,
      role: "ADMIN",
    });
  });

  it("records the bootstrap in the audit log", async () => {
    const result = await bootstrapGroup(db, input);
    const logs = await db.select().from(auditLogs);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      action: "group.bootstrapped",
      groupId: result.groupId,
      actorProfileId: result.profileId,
    });
  });

  // The setup page creates the profile when it opens, before the form is sent, so the name in
  // the form has to replace the one the profile was created with.
  it("reuses the profile of a user who already signed in and keeps the name typed in the setup", async () => {
    const existing = await createProfile(db, "Existing name");
    const result = await bootstrapGroup(db, {
      ...input,
      authUserId: existing.authUserId,
      displayName: "Another name",
    });

    expect(result.profileId).toBe(existing.id);
    const allProfiles = await db.select().from(profiles);
    expect(allProfiles).toHaveLength(1);
    expect(allProfiles[0].displayName).toBe("Another name");
  });

  it("refuses a second bootstrap and creates nothing", async () => {
    await bootstrapGroup(db, input);

    await expect(
      bootstrapGroup(db, { ...input, authUserId: "auth-intruder", groupName: "Other" }),
    ).rejects.toBeInstanceOf(BootstrapAlreadyCompletedError);

    expect(await db.select().from(groups)).toHaveLength(1);
    expect(await db.select().from(memberships)).toHaveLength(1);
    expect(
      await db.select().from(profiles).where(eq(profiles.authUserId, "auth-intruder")),
    ).toHaveLength(0);
  });

  it("lets exactly one of several concurrent bootstraps succeed", async () => {
    const attempts = await Promise.allSettled(
      Array.from({ length: 6 }, (_, i) =>
        bootstrapGroup(db, { ...input, authUserId: `auth-${i}`, groupName: `Group ${i}` }),
      ),
    );

    expect(attempts.filter((a) => a.status === "fulfilled")).toHaveLength(1);
    for (const attempt of attempts) {
      if (attempt.status === "rejected") {
        expect(attempt.reason).toBeInstanceOf(BootstrapAlreadyCompletedError);
      }
    }
    expect(await db.select().from(groups)).toHaveLength(1);
    expect(await db.select().from(memberships)).toHaveLength(1);
  });

  it("waits for a concurrent bootstrap to finish before deciding", async () => {
    let finishedEarly = false;
    let release!: () => void;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });

    // A rival bootstrap holds the lock and has created the group, but has not committed yet.
    const rival = db.transaction(async (tx) => {
      await lockBootstrap(tx);
      await tx.insert(groups).values({ name: "Rival", slug: "rival" });
      await released;
    });
    await new Promise((resolve) => setTimeout(resolve, 200));

    const attempt = bootstrapGroup(db, input).then(
      () => {
        finishedEarly = true;
      },
      (error: unknown) => {
        finishedEarly = true;
        throw error;
      },
    );
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(finishedEarly).toBe(false);

    release();
    await rival;
    await expect(attempt).rejects.toBeInstanceOf(BootstrapAlreadyCompletedError);
    expect(await db.select().from(groups)).toHaveLength(1);
  });

  it("rejects invalid input before touching the database", async () => {
    await expect(bootstrapGroup(db, { ...input, groupName: "   " })).rejects.toThrow();
    await expect(bootstrapGroup(db, { ...input, displayName: "x".repeat(81) })).rejects.toThrow();
    expect(await db.select().from(groups)).toHaveLength(0);
  });
});
