import { describe, expect, it } from "vitest";
import {
  suggestUsername,
  USERNAME_DOMAIN,
  usernameFromEmail,
  usernameToEmail,
} from "@/lib/auth/username";
import { signInSchema, signUpSchema, usernameSchema } from "@/lib/validation/auth";
import { planUsernameBackfill } from "@/services/account-service";

describe("synthetic addresses", () => {
  it("round-trips a username and can never receive mail", () => {
    expect(usernameToEmail("anna_92")).toBe(`anna_92@${USERNAME_DOMAIN}`);
    expect(usernameFromEmail(usernameToEmail("anna_92"))).toBe("anna_92");
    expect(USERNAME_DOMAIN.endsWith(".invalid")).toBe(true);
  });

  it("recognises only its own domain", () => {
    expect(usernameFromEmail("anna@gmail.com")).toBeNull();
    expect(usernameFromEmail(`anna@x.${USERNAME_DOMAIN}`)).toBeNull();
    expect(usernameFromEmail(`a b@${USERNAME_DOMAIN}`)).toBeNull();
    expect(usernameFromEmail(`ANNA@${USERNAME_DOMAIN.toUpperCase()}`)).toBe("anna");
  });
});

describe("usernameSchema", () => {
  it("trims and lowercases", () => {
    expect(usernameSchema.parse("  Anna_92 ")).toBe("anna_92");
  });

  it.each(["ab", "a".repeat(21), "anna rossi", "anna.rossi", "àlex", "anna@x"])(
    "rejects %j",
    (value) => {
      expect(usernameSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe("sign-in and sign-up schemas", () => {
  it("sign-in takes a username, whatever it looks like, and a password", () => {
    expect(signInSchema.parse({ username: " Anna ", password: "x" }).username).toBe("anna");
    expect(signInSchema.safeParse({ username: "", password: "x" }).success).toBe(false);
  });

  it("sign-up needs username, visible name and a password of 8 to 128 characters", () => {
    const ok = { username: "anna", name: "Anna Rossi", password: "password-lunga" };
    expect(signUpSchema.safeParse(ok).success).toBe(true);
    expect(signUpSchema.safeParse({ ...ok, name: " " }).success).toBe(false);
    expect(signUpSchema.safeParse({ ...ok, password: "short" }).success).toBe(false);
    expect(signUpSchema.safeParse({ ...ok, username: "a" }).success).toBe(false);
  });
});

describe("suggestUsername", () => {
  it("drops accents and punctuation", () => {
    expect(suggestUsername("Mauro", new Set())).toBe("mauro");
    expect(suggestUsername("José Álvarez!", new Set())).toBe("jose_alvarez");
  });

  it("pads short names, truncates long ones and numbers taken ones", () => {
    expect(suggestUsername("Al", new Set())).toBe("al_");
    expect(suggestUsername("???", new Set())).toBe("utente");
    expect(suggestUsername("a".repeat(40), new Set())).toHaveLength(16);
    expect(suggestUsername("Mauro", new Set(["mauro", "mauro2"]))).toBe("mauro3");
  });
});

describe("planUsernameBackfill", () => {
  const row = (id: string, displayName: string, email: string, username: string | null = null) => ({
    id,
    displayName,
    email,
    username,
  });

  it("names legacy accounts after their visible name and keeps their email for sign-in", () => {
    expect(
      planUsernameBackfill([
        row("1", "Mauro", "makuma85@gmail.com"),
        row("2", "Test", "t@example.com"),
      ]),
    ).toEqual([
      { id: "1", username: "mauro", authEmail: "makuma85@gmail.com" },
      { id: "2", username: "test", authEmail: "t@example.com" },
    ]);
  });

  it("never reuses a username, whether already assigned or just planned", () => {
    const plan = planUsernameBackfill([
      row("1", "Anna", "a@x.it", "anna"),
      row("2", "Anna", "b@x.it"),
      row("3", "Anna", "c@x.it"),
    ]);
    expect(plan.map((p) => p.username)).toEqual(["anna2", "anna3"]);
  });

  it("leaves accounts that already have a username alone", () => {
    expect(planUsernameBackfill([row("1", "Anna", "a@x.it", "anna")])).toEqual([]);
  });

  it("keeps the username of a synthetic address", () => {
    expect(planUsernameBackfill([row("1", "Anna R", usernameToEmail("arossi"))])).toEqual([
      { id: "1", username: "arossi", authEmail: usernameToEmail("arossi") },
    ]);
  });
});
