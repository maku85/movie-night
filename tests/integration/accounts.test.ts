import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { usernameToEmail } from "@/lib/auth/username";
import { profiles } from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { ensureProfile, resolveAccess } from "@/services/access-service";
import {
  inviteTokenFromPath,
  isUsernameTaken,
  loginEmailFor,
  registrationAllowed,
} from "@/services/account-service";
import { createInvitation, revokeInvitation } from "@/services/invitation-service";
import { expectPgError, resetDb, setupGroup } from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

async function profileWith(username: string | null, authEmail: string | null) {
  const [profile] = await db
    .insert(profiles)
    .values({
      authUserId: `auth-${crypto.randomUUID()}`,
      displayName: "Someone",
      username,
      authEmail,
    })
    .returning();
  return profile;
}

describe("usernames", () => {
  it("are unique", async () => {
    await profileWith("anna", null);
    await expectPgError(profileWith("anna", null), "23505");
  });

  it("are lowercase, whoever writes them", async () => {
    await expectPgError(profileWith("Anna", null), "23514");
  });

  it("tell whether a name is taken", async () => {
    await profileWith("anna", null);
    expect(await isUsernameTaken(db, "anna")).toBe(true);
    expect(await isUsernameTaken(db, "marco")).toBe(false);
  });
});

describe("loginEmailFor", () => {
  it("uses the stored address of an account that predates usernames", async () => {
    await profileWith("paolo", "paolo@example.com");
    expect(await loginEmailFor(db, "paolo")).toBe("paolo@example.com");
  });

  it("derives the address for a new account, even before its profile exists", async () => {
    await profileWith("anna", usernameToEmail("anna"));
    expect(await loginEmailFor(db, "anna")).toBe(usernameToEmail("anna"));
    expect(await loginEmailFor(db, "nuova")).toBe(usernameToEmail("nuova"));
  });
});

describe("a username that is already taken at profile creation", () => {
  const identity = (username: string) => ({
    authUserId: `auth-${crypto.randomUUID()}`,
    name: "Newcomer",
    email: usernameToEmail(username),
    image: null,
  });

  it("is refused by ensureProfile, which leaves the existing profile alone", async () => {
    const existing = await profileWith("paolo", "paolo@example.com");
    const error = await ensureProfile(db, identity("paolo")).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe("USERNAME_TAKEN");
    expect(await loginEmailFor(db, "paolo")).toBe("paolo@example.com");
    expect(existing.username).toBe("paolo");
  });

  it("does not stop the account from opening when it is only met later", async () => {
    await profileWith("paolo", "paolo@example.com");
    const access = await resolveAccess(db, identity("paolo"));
    expect(access.profile).toMatchObject({ username: null, displayName: "Newcomer" });
    expect(await loginEmailFor(db, "paolo")).toBe("paolo@example.com");
  });

  it("creates the profile with its username when it is free", async () => {
    const profile = await ensureProfile(db, identity("anna"));
    expect(profile).toMatchObject({ username: "anna", authEmail: usernameToEmail("anna") });
  });
});

describe("registrationAllowed", () => {
  it("lets anyone register on an open installation", async () => {
    await setupGroup(db);
    expect(await registrationAllowed(db, "open", "/")).toBe(true);
  });

  it("lets the first admin register on an invite-only installation with no group yet", async () => {
    expect(await registrationAllowed(db, "invite-only", "/")).toBe(true);
  });

  it("asks for a usable invitation once a group exists", async () => {
    const { admin } = await setupGroup(db);
    const valid = await createInvitation(db, admin);
    const revoked = await createInvitation(db, admin);
    await revokeInvitation(db, admin, revoked.id);

    expect(await registrationAllowed(db, "invite-only", "/")).toBe(false);
    expect(await registrationAllowed(db, "invite-only", `/invite/${valid.token}`)).toBe(true);
    expect(await registrationAllowed(db, "invite-only", `/invite/${revoked.token}`)).toBe(false);
    expect(await registrationAllowed(db, "invite-only", `/invite/${"a".repeat(43)}`)).toBe(false);
  });
});

describe("inviteTokenFromPath", () => {
  it("takes the token of an invitation page only", () => {
    const token = "A".repeat(43);
    expect(inviteTokenFromPath(`/invite/${token}`)).toBe(token);
    expect(inviteTokenFromPath(`/invite/${token}/x`)).toBeNull();
    expect(inviteTokenFromPath("/invite/short")).toBeNull();
    expect(inviteTokenFromPath(`/g/x/invite/${token}`)).toBeNull();
    expect(inviteTokenFromPath("/")).toBeNull();
  });
});
