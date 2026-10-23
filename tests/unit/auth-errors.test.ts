import { describe, expect, it } from "vitest";
import { authErrorMessage } from "@/lib/auth/error-messages";

// Status codes and codes as returned by Neon Auth (observed against the real service).
const wrongPassword = {
  status: 401,
  code: "INVALID_EMAIL_OR_PASSWORD",
  message: "Invalid email or password",
};
const exists = {
  status: 422,
  code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL",
  message: "User already exists. Use another email.",
};
const tooMany = { status: 429 };

describe("authErrorMessage", () => {
  it("does not reveal whether the username or the password was wrong", () => {
    expect(authErrorMessage(wrongPassword, "sign-in")).toBe("Nome utente o password non corretti.");
  });

  it("says when a username is already taken", () => {
    expect(authErrorMessage(exists, "sign-up")).toBe(
      "Questo nome utente è già in uso. Scegline un altro.",
    );
  });

  it("reports rate limiting instead of a wrong password", () => {
    expect(authErrorMessage(tooMany, "sign-in")).toContain("Troppi tentativi");
    expect(authErrorMessage(tooMany, "sign-up")).toContain("Troppi tentativi");
  });

  it("reports an unavailable service", () => {
    expect(authErrorMessage({ status: 503 }, "sign-in")).toContain("non è disponibile");
    expect(authErrorMessage({}, "sign-up")).toContain("non è disponibile");
  });

  it("falls back to a generic sign-up message", () => {
    expect(authErrorMessage({ status: 400, code: "PASSWORD_TOO_SHORT" }, "sign-up")).toContain(
      "Registrazione non riuscita",
    );
  });
});
