import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { listMemberDirectory } from "@/services/membership-service";
import { updateAvatar } from "@/services/profile-service";
import {
  addMember,
  addMemberProfile,
  createGroup,
  createProfile,
  resetDb,
  setupGroup,
} from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

describe("listMemberDirectory", () => {
  it("lists this group's members by name for any member, with avatars and no roles", async () => {
    const { groupId, admin } = await setupGroup(db);
    const zoe = await addMemberProfile(db, groupId, "MEMBER", "Zoe");
    const anna = await addMemberProfile(db, groupId, "MEMBER", "Anna");
    await updateAvatar(db, anna.profile.id, { avatarColor: "pink", avatarCreature: "k3f9a2zq" });
    const other = await createGroup(db, "Altro");
    const stranger = await createProfile(db, "Estranea");
    await addMember(db, other.id, stranger.id);

    const seenByMember = await listMemberDirectory(db, zoe.actor);
    expect(seenByMember.map((m) => m.displayName)).toEqual(
      [...seenByMember.map((m) => m.displayName)].sort((a, b) => a.localeCompare(b)),
    );
    expect(seenByMember.map((m) => m.displayName)).toContain("Anna");
    expect(seenByMember.map((m) => m.displayName)).not.toContain("Estranea");
    expect(seenByMember).toHaveLength(3);
    expect(seenByMember.find((m) => m.displayName === "Anna")).toEqual({
      profileId: anna.profile.id,
      displayName: "Anna",
      avatarColor: "pink",
      avatarCreature: "k3f9a2zq",
    });
    expect(Object.keys(seenByMember[0]).sort()).toEqual([
      "avatarColor",
      "avatarCreature",
      "displayName",
      "profileId",
    ]);
    expect(await listMemberDirectory(db, admin)).toHaveLength(3);
  });

  it("refuses someone who is not in the group", async () => {
    const { groupId } = await setupGroup(db);
    const outsider = await createProfile(db, "Fuori");
    const error = await listMemberDirectory(db, { groupId, profileId: outsider.id }).catch(
      (e: unknown) => e,
    );
    expect((error as { code?: string }).code).toBe("NOT_A_MEMBER");
  });
});
