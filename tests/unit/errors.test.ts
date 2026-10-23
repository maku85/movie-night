import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { errorResponse } from "@/lib/api/respond";
import { apiErrorMessage, DomainError, type ErrorCode, userMessage } from "@/lib/errors";

describe("apiErrorMessage", () => {
  it("uses the public error code rather than the server's English message", () => {
    expect(
      apiErrorMessage({ code: "LAST_ADMIN", message: "The last administrator cannot be removed" }),
    ).toBe("Deve restare almeno un amministratore.");
    expect(apiErrorMessage({ code: "UNKNOWN", message: "internal detail" })).not.toContain(
      "internal detail",
    );
  });
});

import { TmdbError } from "@/lib/tmdb/types";

describe("DomainError", () => {
  it.each<[ErrorCode, number]>([
    ["UNAUTHENTICATED", 401],
    ["FORBIDDEN", 403],
    ["NOT_A_MEMBER", 403],
    ["NOT_FOUND", 404],
    ["LAST_ADMIN", 409],
    ["GROUP_FULL", 409],
    ["INVITATION_INVALID", 404],
    ["INVITATION_EXPIRED", 410],
    ["INVITATION_USED", 409],
    ["RATE_LIMITED", 429],
  ])("%s maps to HTTP %i", (code, status) => {
    expect(new DomainError(code, "x").status).toBe(status);
  });

  it("shows end users an Italian message, never the internal one", () => {
    expect(userMessage(new DomainError("GROUP_FULL", "internal wording"))).toContain("gruppo");
    expect(userMessage(new Error("database exploded"))).not.toContain("database");
  });
});

describe("errorResponse", () => {
  it("serialises domain errors as { code, message, details }", async () => {
    const response = errorResponse(new DomainError("GROUP_FULL", "Full", { limit: 8 }));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      code: "GROUP_FULL",
      message: "Full",
      details: { limit: 8 },
    });
  });

  it("tells the client when to retry after rate limiting", async () => {
    const response = errorResponse(
      new DomainError("RATE_LIMITED", "Slow down", { retryAfterSeconds: 42 }),
    );
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("42");
  });

  it("reports validation problems as 400", async () => {
    const parsed = z.object({ role: z.enum(["ADMIN", "MEMBER"]) }).safeParse({ role: "OWNER" });
    if (parsed.success) throw new Error("expected a validation error");
    const response = errorResponse(parsed.error);
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe("VALIDATION_ERROR");
  });

  it("hides unexpected errors behind a generic 500 and does not log their details", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const secret = new Error("insert into profiles values ('s3cret-token')");
    const response = errorResponse(secret);
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(text).not.toContain("s3cret-token");
    expect(JSON.stringify(log.mock.calls)).not.toContain("s3cret-token");
    log.mockRestore();
  });

  it("never caches error responses", () => {
    expect(errorResponse(new DomainError("NOT_FOUND", "x")).headers.get("Cache-Control")).toBe(
      "no-store",
    );
  });
});

describe("errorResponse for TMDB failures", () => {
  it("turns a movie TMDB does not know into a 404", async () => {
    const response = errorResponse(new TmdbError("not_found", "x", 404));
    expect(response.status).toBe(404);
    expect((await response.json()).code).toBe("NOT_FOUND");
  });

  it("reports any other TMDB failure as a temporary 503 without details", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const kind of [
      "unavailable",
      "rate_limited",
      "unauthorized",
      "invalid_response",
      "bad_request",
    ] as const) {
      const response = errorResponse(new TmdbError(kind, "internal detail"));
      expect(response.status, kind).toBe(503);
      const body = await response.json();
      expect(body.code).toBe("CATALOG_UNAVAILABLE");
      expect(JSON.stringify(body)).not.toContain("internal detail");
    }
    log.mockRestore();
  });

  it("logs the kind of failure, so a wrong TMDB token gets noticed", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    errorResponse(new TmdbError("unauthorized", "x", 401));
    expect(log).toHaveBeenCalledWith(expect.any(String), "unauthorized");
    log.mockRestore();
  });
});
