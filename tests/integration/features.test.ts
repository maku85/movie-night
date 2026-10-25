import { and, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auditLogs, groupFeatures } from "@/lib/db/schema";
import { lockGroup } from "@/lib/db/transaction";
import { DomainError } from "@/lib/errors";
import {
  assertFeatureEnabled,
  getFeatureStates,
  isFeatureEnabled,
  setFeature,
} from "@/services/feature-service";
import { addMemberProfile, raceAgainstOpenTransaction, resetDb, setupGroup } from "./helpers";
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

const featureAudits = async () =>
  (await db.select().from(auditLogs))
    .filter((log) => log.action.startsWith("feature."))
    .map((log) => log.action);

describe("optional features", () => {
  it("are all off for a new group, and a missing row means off", async () => {
    const { groupId, admin } = await setupGroup(db);
    expect(await getFeatureStates(db, admin)).toEqual({
      ATTENDANCE: { enabled: false, config: {} },
      RATINGS: { enabled: false, config: {} },
      STATS: { enabled: false, config: {} },
      THEME: { enabled: false, config: {} },
      VARIETY: { enabled: false, config: {} },
      GENRE_WHEEL: { enabled: false, config: {} },
      MEMBER_DRAW: { enabled: false, config: {} },
      CATALOG_SWIPE: { enabled: false, config: {} },
      ANONYMOUS_PROPOSALS: { enabled: false, config: {} },
    });
    expect(await isFeatureEnabled(db, groupId, "ATTENDANCE")).toBe(false);
    expect(await codeOf(assertFeatureEnabled(db, groupId, "ATTENDANCE"))).toBe("FEATURE_DISABLED");
  });

  it("can be turned on and off by an admin, with an audit entry for each change", async () => {
    const { groupId, admin } = await setupGroup(db);
    await setFeature(db, admin, "ATTENDANCE", { enabled: true });
    expect(await isFeatureEnabled(db, groupId, "ATTENDANCE")).toBe(true);
    await assertFeatureEnabled(db, groupId, "ATTENDANCE");

    // Same state again: nothing to record.
    await setFeature(db, admin, "ATTENDANCE", { enabled: true });
    await setFeature(db, admin, "ATTENDANCE", { enabled: false });
    expect(await isFeatureEnabled(db, groupId, "ATTENDANCE")).toBe(false);
    expect(await featureAudits()).toEqual(["feature.enabled", "feature.disabled"]);
  });

  it("only an admin can change them; a member can read them", async () => {
    const { groupId, admin } = await setupGroup(db);
    const anna = await addMemberProfile(db, groupId, "MEMBER", "Anna");
    expect(await codeOf(setFeature(db, anna.actor, "ATTENDANCE", { enabled: true }))).toBe(
      "FORBIDDEN",
    );
    await setFeature(db, admin, "ATTENDANCE", { enabled: true });
    expect((await getFeatureStates(db, anna.actor)).ATTENDANCE.enabled).toBe(true);
    expect(await featureAudits()).toEqual(["feature.enabled"]);
  });

  it("a stranger can neither read nor change them", async () => {
    const { groupId } = await setupGroup(db);
    const stranger = { groupId, profileId: crypto.randomUUID() };
    expect(await codeOf(getFeatureStates(db, stranger))).toBe("NOT_A_MEMBER");
    expect(await codeOf(setFeature(db, stranger, "ATTENDANCE", { enabled: true }))).toBe(
      "NOT_A_MEMBER",
    );
  });

  it("ratings need attendance, and attendance stays on while ratings are on", async () => {
    const { admin } = await setupGroup(db);
    expect(await codeOf(setFeature(db, admin, "RATINGS", { enabled: true }))).toBe(
      "FEATURE_DEPENDENCY",
    );
    await setFeature(db, admin, "ATTENDANCE", { enabled: true });
    await setFeature(db, admin, "RATINGS", { enabled: true });
    expect(await codeOf(setFeature(db, admin, "ATTENDANCE", { enabled: false }))).toBe(
      "FEATURE_DEPENDENCY",
    );
    await setFeature(db, admin, "RATINGS", { enabled: false });
    await setFeature(db, admin, "ATTENDANCE", { enabled: false });
  });

  it("turning a feature off keeps its row and options", async () => {
    const { groupId, admin } = await setupGroup(db);
    await setFeature(db, admin, "ATTENDANCE", { enabled: true });
    await setFeature(db, admin, "ATTENDANCE", { enabled: false });
    const rows = await db
      .select()
      .from(groupFeatures)
      .where(and(eq(groupFeatures.groupId, groupId), eq(groupFeatures.feature, "ATTENDANCE")));
    expect(rows).toHaveLength(1);
    expect(rows[0].enabled).toBe(false);
  });

  it("rejects options a feature does not define", async () => {
    const { admin } = await setupGroup(db);
    expect(await codeOf(setFeature(db, admin, "ATTENDANCE", { config: { limit: 3 } }))).toBe(
      "VALIDATION_ERROR",
    );
    expect(await db.select().from(groupFeatures)).toHaveLength(0);
  });

  it("checks the dependencies under the group lock", async () => {
    const { groupId, admin } = await setupGroup(db);
    await setFeature(db, admin, "ATTENDANCE", { enabled: true });
    await setFeature(db, admin, "RATINGS", { enabled: true });

    // Another admin action holds the lock and turns ratings off. Turning attendance off must
    // wait for it and then see that nothing depends on attendance any more.
    const result = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await lockGroup(tx, groupId);
        await tx
          .update(groupFeatures)
          .set({ enabled: false })
          .where(and(eq(groupFeatures.groupId, groupId), eq(groupFeatures.feature, "RATINGS")));
      },
      () => setFeature(db, admin, "ATTENDANCE", { enabled: false }),
    );
    expect(result.ok).toBe(true);
    expect(await isFeatureEnabled(db, groupId, "ATTENDANCE")).toBe(false);
  });
});
