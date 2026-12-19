import type { ErrorEvent } from "@sentry/nextjs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const sentry = vi.hoisted(() => ({ captured: [] as unknown[] }));
vi.mock("@sentry/nextjs", () => ({
  captureException: (error: unknown) => sentry.captured.push(error),
}));
vi.mock("@/lib/env/server", () => ({ getServerEnv: () => ({ APP_URL: "http://localhost:3100" }) }));
const tunnel = vi.hoisted(() => ({ forwarded: 0 }));
vi.mock("@sentry/nextjs/tunnel", () => ({
  POST: async () => {
    tunnel.forwarded++;
    return new Response(null, { status: 200 });
  },
}));

import { errorResponse } from "@/lib/api/respond";
import { DomainError, userMessage } from "@/lib/errors";
import { isUnexpected } from "@/lib/monitoring/report";
import {
  scrubBreadcrumb,
  scrubEvent,
  scrubText,
  scrubUrl,
  sentryDsn,
  sharedSentryOptions,
} from "@/lib/monitoring/sentry-options";
import { TmdbError } from "@/lib/tmdb/types";

const TOKEN = "Zx3_kP9qLm2Vb7Nw4Rt8Yh1Jd6Fs0Gc5Ae2Uo9Ii4Kl";

beforeEach(() => {
  sentry.captured.length = 0;
  tunnel.forwarded = 0;
});

describe("what is sent to Sentry", () => {
  it("masks invitation tokens, query strings and fragments in URLs", () => {
    expect(scrubUrl(`https://app.example/invite/${TOKEN}?next=/g/abc#top`)).toBe(
      "https://app.example/invite/[token]",
    );
    expect(scrubUrl("/g/cv7k3m2x/admin/selections")).toBe("/g/cv7k3m2x/admin/selections");
  });

  it("drops the bound values of a failed query but keeps the query", () => {
    const message = `Failed query: select * from "invitations" where "token_hash" = $1\nparams: ${TOKEN},abc`;
    expect(scrubText(message)).toBe(
      'Failed query: select * from "invitations" where "token_hash" = $1 params: [redacted]',
    );
  });

  it("masks anything token-like, but not long names without digits", () => {
    expect(scrubText(`bad token ${TOKEN} here`)).toBe("bad token [redacted] here");
    expect(
      scrubText('violates check constraint "group_settings_screening_day_time_together"'),
    ).toBe('violates check constraint "group_settings_screening_day_time_together"');
  });

  it("keeps the URL, method and browser of a request, and nothing else", () => {
    const event = scrubEvent({
      type: undefined,
      user: { id: "u1", email: "a@b.c" },
      request: {
        url: `https://app.example/invite/${TOKEN}`,
        method: "POST",
        headers: { Cookie: "session=secret", "user-agent": "Firefox", Authorization: "Bearer x" },
        cookies: { session: "secret" },
        data: { password: "x" },
        query_string: "token=abc",
      },
      exception: { values: [{ type: "Error", value: `token ${TOKEN}` }] },
      breadcrumbs: [{ category: "fetch", data: { url: `/invite/${TOKEN}?a=1` } }],
    } as ErrorEvent);
    expect(event.user).toBeUndefined();
    expect(event.request).toEqual({
      url: "https://app.example/invite/[token]",
      method: "POST",
      headers: { "User-Agent": "Firefox" },
    });
    expect(event.exception?.values?.[0].value).toBe("token [redacted]");
    expect(event.breadcrumbs?.[0].data?.url).toBe("/invite/[token]");
  });

  it("cleans navigation breadcrumbs too", () => {
    expect(
      scrubBreadcrumb({
        category: "navigation",
        data: { from: `/invite/${TOKEN}`, to: "/g/a?x=1" },
      }).data,
    ).toEqual({ from: "/invite/[token]", to: "/g/a" });
  });
});

describe("the Sentry options", () => {
  it("are off without a valid DSN, and never send personal data or traces", () => {
    expect(sentryDsn(undefined)).toBeUndefined();
    expect(sentryDsn("not a url")).toBeUndefined();
    expect(sentryDsn(" https://key@o1.ingest.sentry.io/2 ")).toBe(
      "https://key@o1.ingest.sentry.io/2",
    );
    expect(sharedSentryOptions(undefined, undefined)).toMatchObject({ enabled: false });
    const on = sharedSentryOptions("https://key@o1.ingest.sentry.io/2", "production");
    expect(on).toMatchObject({ enabled: true, environment: "production" });
    expect(on).not.toHaveProperty("tracesSampleRate");
    // Every category the SDK collects by default is off, except the user agent.
    expect(on.dataCollection).toMatchObject({
      userInfo: false,
      cookies: false,
      httpHeaders: { allow: ["user-agent"] },
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
    });
  });
});

describe("which errors are reported", () => {
  it("only bugs: not refusals, invalid input or TMDB outages", () => {
    expect(isUnexpected(new Error("boom"))).toBe(true);
    expect(isUnexpected("thrown string")).toBe(true);
    expect(isUnexpected(new DomainError("INTERNAL", "x"))).toBe(true);
    expect(isUnexpected(new DomainError("FORBIDDEN", "x"))).toBe(false);
    expect(isUnexpected(new DomainError("SCREENING_ACTIVE", "x"))).toBe(false);
    expect(isUnexpected(z.string().safeParse(1).error)).toBe(false);
    for (const kind of ["unauthorized", "bad_request", "invalid_response"] as const) {
      expect(isUnexpected(new TmdbError(kind, "x")), kind).toBe(true);
    }
    for (const kind of ["not_found", "rate_limited", "unavailable"] as const) {
      expect(isUnexpected(new TmdbError(kind, "x")), kind).toBe(false);
    }
  });

  it("an API that fails unexpectedly reports once; an expected refusal does not", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const bug = new TypeError("cannot read x");
    expect(errorResponse(bug).status).toBe(500);
    expect(errorResponse(new DomainError("NOT_FOUND", "x")).status).toBe(404);
    expect(errorResponse(new TmdbError("unavailable", "down")).status).toBe(503);
    expect(sentry.captured).toEqual([bug]);
  });

  it("a server action that fails unexpectedly reports it", () => {
    const bug = new Error("db gone");
    userMessage(bug);
    userMessage(new DomainError("RATE_LIMITED", "x"));
    expect(sentry.captured).toEqual([bug]);
  });
});

describe("the browser's tunnel", () => {
  const post = (origin?: string) =>
    new Request("http://localhost:3100/api/monitoring", {
      method: "POST",
      body: "envelope",
      headers: origin ? { origin } : {},
    });

  it("forwards only what comes from the app's own origin", async () => {
    const { POST } = await import("@/app/api/monitoring/route");
    expect((await POST(post("https://evil.example"))).status).toBe(403);
    expect((await POST(post())).status).toBe(403);
    expect(tunnel.forwarded).toBe(0);
    expect((await POST(post("http://localhost:3100"))).status).toBe(200);
    expect(tunnel.forwarded).toBe(1);
  });
});
