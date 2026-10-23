import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { usernameToEmail } from "@/lib/auth/username";
import { profiles } from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { ensureProfile, resolveAccess } from "@/services/access-service";
import { isUsernameTaken, loginEmailFor } from "@/services/account-service";
import { expectPgError, resetDb } from "./helpers";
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
    await profileWith("mauro", "makuma85@gmail.com");
    expect(await loginEmailFor(db, "mauro")).toBe("makuma85@gmail.com");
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
    const existing = await profileWith("mauro", "makuma85@gmail.com");
    const error = await ensureProfile(db, identity("mauro")).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe("USERNAME_TAKEN");
    expect(await loginEmailFor(db, "mauro")).toBe("makuma85@gmail.com");
    expect(existing.username).toBe("mauro");
  });

  it("does not stop the account from opening when it is only met later", async () => {
    await profileWith("mauro", "makuma85@gmail.com");
    const access = await resolveAccess(db, identity("mauro"));
    expect(access.profile).toMatchObject({ username: null, displayName: "Newcomer" });
    expect(await loginEmailFor(db, "mauro")).toBe("makuma85@gmail.com");
  });

  it("creates the profile with its username when it is free", async () => {
    const profile = await ensureProfile(db, identity("anna"));
    expect(profile).toMatchObject({ username: "anna", authEmail: usernameToEmail("anna") });
  });
});
