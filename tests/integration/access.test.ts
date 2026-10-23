import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { usernameToEmail } from "@/lib/auth/username";
import { profiles } from "@/lib/db/schema";
import { type AuthUser, resolveAccess } from "@/services/access-service";
import { addMemberProfile, createGroup, resetDb, setupGroup } from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

const user = (overrides: Partial<AuthUser> = {}): AuthUser => ({
  authUserId: `auth-${crypto.randomUUID()}`,
  name: "Anna Rossi",
  email: "anna@example.com",
  image: null,
  ...overrides,
});

describe("resolveAccess: usernames", () => {
  it("takes the username from a synthetic address and remembers the sign-in address", async () => {
    const email = usernameToEmail("anna_92");
    const { profile } = await resolveAccess(db, user({ email }));
    expect(profile).toMatchObject({ username: "anna_92", authEmail: email });
  });

  it("leaves the username empty for an account with a real email", async () => {
    const { profile } = await resolveAccess(db, user({ email: "anna@example.com" }));
    expect(profile).toMatchObject({ username: null, authEmail: "anna@example.com" });
  });
});

describe("resolveAccess", () => {
  it("reports that no group exists yet and creates the profile", async () => {
    const access = await resolveAccess(db, user());
    expect(access.status).toBe("no-group");
    expect(access.profile.displayName).toBe("Anna Rossi");
  });

  it("falls back to the email name, trimmed to 80 characters", async () => {
    const noName = await resolveAccess(
      db,
      user({ name: "  ", email: "marco.bianchi@example.com" }),
    );
    expect(noName.profile.displayName).toBe("marco.bianchi");

    const long = await resolveAccess(db, user({ name: "x".repeat(200) }));
    expect(long.profile.displayName).toHaveLength(80);
  });

  it("treats a signed-in stranger as not a member", async () => {
    const { groupId } = await setupGroup(db);
    const access = await resolveAccess(db, user());
    expect(access).toMatchObject({ status: "not-member", groupId });
  });

  it("recognises members and administrators", async () => {
    const { groupId, admin } = await setupGroup(db);
    const member = await addMemberProfile(db, groupId, "MEMBER");
    const [memberAuth] = await db
      .select({ authUserId: profiles.authUserId })
      .from(profiles)
      .where(eq(profiles.id, member.profile.id));
    const [adminAuth] = await db
      .select({ authUserId: profiles.authUserId })
      .from(profiles)
      .where(eq(profiles.id, admin.profileId));

    const asMember = await resolveAccess(db, user({ authUserId: memberAuth.authUserId }));
    expect(asMember).toMatchObject({ status: "member", role: "MEMBER", groupName: "Friends" });
    const asAdmin = await resolveAccess(db, user({ authUserId: adminAuth.authUserId }));
    expect(asAdmin).toMatchObject({ status: "member", role: "ADMIN" });
  });

  it("keeps one profile per identity and does not overwrite a renamed profile", async () => {
    const identity = user();
    const first = await resolveAccess(db, identity);
    await db
      .update(profiles)
      .set({ displayName: "Annina" })
      .where(eq(profiles.id, first.profile.id));

    const second = await resolveAccess(db, { ...identity, name: "Another Name" });
    expect(second.profile.id).toBe(first.profile.id);
    expect(second.profile.displayName).toBe("Annina");
  });

  it("creates a single profile when the first requests arrive together", async () => {
    await createGroup(db);
    const identity = user();
    const results = await Promise.all(Array.from({ length: 6 }, () => resolveAccess(db, identity)));
    expect(new Set(results.map((r) => r.profile.id)).size).toBe(1);
    expect(
      await db.select().from(profiles).where(eq(profiles.authUserId, identity.authUserId)),
    ).toHaveLength(1);
  });
});
