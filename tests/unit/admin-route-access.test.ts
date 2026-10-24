import { describe, expect, it, vi } from "vitest";
import { DomainError } from "@/lib/errors";

vi.mock("@/lib/auth/guards", () => ({
  requireAdmin: async () => {
    throw new Error("member-redirect");
  },
  requireAdminApi: async () => {
    throw new DomainError("FORBIDDEN", "Administrator role required");
  },
  actorOf: vi.fn(),
}));
vi.mock("@/lib/env/server", () => ({ getServerEnv: () => ({ APP_URL: "http://localhost:3100" }) }));

const pages = [
  () => import("@/app/(app)/admin/page"),
  () => import("@/app/(app)/admin/settings/page"),
  () => import("@/app/(app)/admin/providers/page"),
  () => import("@/app/(app)/admin/features/page"),
  () => import("@/app/(app)/admin/members/page"),
  () => import("@/app/(app)/admin/invitations/page"),
  () => import("@/app/(app)/admin/selections/page"),
  () => import("@/app/(app)/admin/screening/page"),
  () => import("@/app/(app)/admin/audit/page"),
] as const;

describe("admin pages with a MEMBER session", () => {
  it.each(pages)("redirects before reading admin data", async (load) => {
    const page = await load();
    await expect(page.default()).rejects.toThrow("member-redirect");
  });
});

const routes = [
  ["GET", () => import("@/app/api/admin/settings/route")],
  ["PATCH", () => import("@/app/api/admin/settings/route")],
  ["GET", () => import("@/app/api/admin/audit/route")],
  ["PATCH", () => import("@/app/api/admin/group/route")],
  ["PUT", () => import("@/app/api/admin/providers/route")],
  ["GET", () => import("@/app/api/admin/features/route")],
  ["PATCH", () => import("@/app/api/admin/features/[feature]/route")],
  ["PUT", () => import("@/app/api/admin/theme/route")],
  ["DELETE", () => import("@/app/api/admin/theme/route")],
  ["GET", () => import("@/app/api/admin/members/route")],
  ["PATCH", () => import("@/app/api/admin/members/[id]/route")],
  ["DELETE", () => import("@/app/api/admin/members/[id]/route")],
  ["POST", () => import("@/app/api/admin/members/[id]/recovery/route")],
  ["GET", () => import("@/app/api/admin/invitations/route")],
  ["POST", () => import("@/app/api/admin/invitations/route")],
  ["DELETE", () => import("@/app/api/admin/invitations/[id]/route")],
  ["GET", () => import("@/app/api/admin/selections/route")],
  ["POST", () => import("@/app/api/admin/selections/draw/route")],
  ["POST", () => import("@/app/api/admin/selections/choose/route")],
  ["POST", () => import("@/app/api/admin/screenings/[id]/postpone/route")],
  ["POST", () => import("@/app/api/admin/screenings/[id]/watched/route")],
  ["POST", () => import("@/app/api/admin/screenings/[id]/cancel/route")],
] as const;

describe("admin APIs with a MEMBER session", () => {
  it.each(routes)("%s returns 403", async (method, load) => {
    const route = await load();
    const handler = (route as Record<string, unknown>)[method] as (
      request: Request,
      context: unknown,
    ) => Promise<Response>;
    const request = new Request("http://localhost:3100/api/admin/test", {
      method,
      headers: { origin: "http://localhost:3100", "content-type": "application/json" },
      ...(method === "GET" ? {} : { body: "{}" }),
    });
    const response = await handler(request, {
      params: Promise.resolve({ id: crypto.randomUUID() }),
    });
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe("FORBIDDEN");
  });
});
