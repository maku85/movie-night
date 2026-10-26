import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { listMembers } from "@/services/membership-service";
import { updateAvatar } from "@/services/profile-service";
import { addMemberProfile, resetDb, setupGroup } from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

describe("avatar", () => {
  it("starts plain, shows up in the member list, changes one field at a time and clears", async () => {
    const { groupId, admin } = await setupGroup(db);
    const anna = await addMemberProfile(db, groupId, "MEMBER", "Anna");
    const lookOf = async () => {
      const member = (await listMembers(db, admin)).find((m) => m.profileId === anna.profile.id);
      return { color: member?.avatarColor, creature: member?.avatarCreature };
    };

    expect(await lookOf()).toEqual({ color: null, creature: null });
    await updateAvatar(db, anna.profile.id, { avatarColor: "teal", avatarCreature: "k3f9a2zq" });
    expect(await lookOf()).toEqual({ color: "teal", creature: "k3f9a2zq" });
    await updateAvatar(db, anna.profile.id, { avatarCreature: null });
    expect(await lookOf()).toEqual({ color: "teal", creature: null });
    await updateAvatar(db, anna.profile.id, {});
    await updateAvatar(db, anna.profile.id, { avatarColor: null });
    expect(await lookOf()).toEqual({ color: null, creature: null });
  });
});
