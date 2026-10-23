import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auditLogs, groupProviders } from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { TmdbError } from "@/lib/tmdb/types";
import {
  listGroupProviders,
  loadProviderDirectory,
  setGroupProviders,
} from "@/services/provider-service";
import { AMAZON_STORE, catalog, createFakeTmdb, NETFLIX, PRIME, SKY } from "./fake-tmdb";
import { addMemberProfile, resetDb, setupGroup } from "./helpers";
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

const ids = async (groupId: string) =>
  (await listGroupProviders(db, groupId)).map((p) => p.id).sort((a, b) => a - b);

describe("setGroupProviders", () => {
  it("stores the chosen services with the names TMDB gives them", async () => {
    const { groupId, admin } = await setupGroup(db);
    await setGroupProviders(db, admin, { providerIds: [NETFLIX, PRIME] }, catalog);
    expect(await listGroupProviders(db, groupId)).toEqual(
      expect.arrayContaining([
        { id: NETFLIX, name: "Netflix" },
        { id: PRIME, name: "Amazon Prime Video" },
      ]),
    );
  });

  it("replaces the previous choice and records what changed", async () => {
    const { groupId, admin } = await setupGroup(db);
    await setGroupProviders(db, admin, { providerIds: [NETFLIX, PRIME] }, catalog);
    await setGroupProviders(db, admin, { providerIds: [PRIME, SKY] }, catalog);

    expect(await ids(groupId)).toEqual([SKY, PRIME]);
    const logs = await db.select().from(auditLogs).where(eq(auditLogs.action, "providers.updated"));
    expect(logs.map((l) => l.details)).toEqual(
      expect.arrayContaining([
        { added: [NETFLIX, PRIME], removed: [] },
        { added: [SKY], removed: [NETFLIX] },
      ]),
    );
  });

  it("counts a repeated id once and does not log an unchanged choice", async () => {
    const { groupId, admin } = await setupGroup(db);
    await setGroupProviders(db, admin, { providerIds: [NETFLIX, NETFLIX] }, catalog);
    await setGroupProviders(db, admin, { providerIds: [NETFLIX] }, catalog);
    expect(await ids(groupId)).toEqual([NETFLIX]);
    expect(
      await db.select().from(auditLogs).where(eq(auditLogs.action, "providers.updated")),
    ).toHaveLength(1);
  });

  it("requires at least one provider", async () => {
    const { groupId, admin } = await setupGroup(db);
    await setGroupProviders(db, admin, { providerIds: [NETFLIX] }, catalog);
    expect(await rejectionCode(setGroupProviders(db, admin, { providerIds: [] }, catalog))).toBe(
      "VALIDATION_ERROR",
    );
    expect(await ids(groupId)).toEqual([NETFLIX]);
  });

  it("refuses ids that are not in TMDB's catalog and changes nothing", async () => {
    const { groupId, admin } = await setupGroup(db);
    await setGroupProviders(db, admin, { providerIds: [NETFLIX] }, catalog);
    const error = await setGroupProviders(
      db,
      admin,
      { providerIds: [PRIME, 424242] },
      catalog,
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).details).toEqual({ unknownProviderIds: [424242] });
    expect(await ids(groupId)).toEqual([NETFLIX]);
  });

  it("is reserved to administrators", async () => {
    const { groupId } = await setupGroup(db);
    const member = await addMemberProfile(db, groupId, "MEMBER");
    expect(
      await rejectionCode(setGroupProviders(db, member.actor, { providerIds: [NETFLIX] }, catalog)),
    ).toBe("FORBIDDEN");
    expect(await db.select().from(groupProviders)).toHaveLength(0);
  });

  it("keeps rentals-only services selectable like any other", async () => {
    const { groupId, admin } = await setupGroup(db);
    await setGroupProviders(db, admin, { providerIds: [AMAZON_STORE] }, catalog);
    expect(await ids(groupId)).toEqual([AMAZON_STORE]);
  });
});

describe("loadProviderDirectory", () => {
  it("combines the group's saved names with TMDB's logos", async () => {
    const tmdb = createFakeTmdb();
    const directory = await loadProviderDirectory(tmdb.client, "IT", [
      { id: NETFLIX, name: "Saved name" },
    ]);
    expect(directory.get(NETFLIX)).toEqual({ name: "Netflix", logoPath: "/netflix.jpg" });
    expect(directory.get(SKY)?.name).toBe("Sky Go");
  });

  it("keeps the saved names, without logos, when TMDB is down", async () => {
    const client = {
      ...createFakeTmdb().client,
      getAvailableProviders: async () => {
        throw new TmdbError("unavailable", "down");
      },
    };
    const directory = await loadProviderDirectory(client, "IT", [{ id: NETFLIX, name: "Netflix" }]);
    expect(directory.get(NETFLIX)).toEqual({ name: "Netflix", logoPath: null });
  });
});
