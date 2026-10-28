import { describe, expect, it, vi } from "vitest";
import { DomainError } from "@/lib/errors";

const guards = vi.hoisted(() => ({ slugs: [] as string[] }));

vi.mock("@/lib/auth/guards", () => ({
  requireGroupAdmin: async (slug: string) => {
    guards.slugs.push(slug);
    throw new Error("member-redirect");
  },
  requireGroupAdminApi: async (slug: string) => {
    guards.slugs.push(slug);
    throw new DomainError("FORBIDDEN", "Administrator role required");
  },
  actorOf: vi.fn(),
}));
vi.mock("@/lib/env/server", () => ({ getServerEnv: () => ({ APP_URL: "http://localhost:3100" }) }));

const pages = [
  () => import("@/app/(app)/g/[slug]/admin/page"),
  () => import("@/app/(app)/g/[slug]/admin/settings/page"),
  () => import("@/app/(app)/g/[slug]/admin/providers/page"),
  () => import("@/app/(app)/g/[slug]/admin/features/page"),
  () => import("@/app/(app)/g/[slug]/admin/members/page"),
  () => import("@/app/(app)/g/[slug]/admin/invitations/page"),
  () => import("@/app/(app)/g/[slug]/admin/selections/page"),
  () => import("@/app/(app)/g/[slug]/admin/audit/page"),
] as const;

describe("admin pages with a MEMBER session", () => {
  it.each(pages)("redirects before reading admin data", async (load) => {
    const page = await load();
    guards.slugs.length = 0;
    await expect(
      page.default({
        params: Promise.resolve({ slug: "beta" }),
        searchParams: Promise.resolve({}),
      } as never),
    ).rejects.toThrow("member-redirect");
    expect(guards.slugs).toEqual(["beta"]);
  });
});

const routes = [
  ["GET", () => import("@/app/api/g/[slug]/admin/settings/route")],
  ["PATCH", () => import("@/app/api/g/[slug]/admin/settings/route")],
  ["GET", () => import("@/app/api/g/[slug]/admin/audit/route")],
  ["PATCH", () => import("@/app/api/g/[slug]/admin/group/route")],
  ["PUT", () => import("@/app/api/g/[slug]/admin/providers/route")],
  ["GET", () => import("@/app/api/g/[slug]/admin/features/route")],
  ["PATCH", () => import("@/app/api/g/[slug]/admin/features/[feature]/route")],
  ["PUT", () => import("@/app/api/g/[slug]/admin/theme/route")],
  ["DELETE", () => import("@/app/api/g/[slug]/admin/theme/route")],
  ["PUT", () => import("@/app/api/g/[slug]/admin/screening-date/route")],
  ["DELETE", () => import("@/app/api/g/[slug]/admin/screening-date/route")],
  ["GET", () => import("@/app/api/g/[slug]/admin/members/route")],
  ["PATCH", () => import("@/app/api/g/[slug]/admin/members/[id]/route")],
  ["DELETE", () => import("@/app/api/g/[slug]/admin/members/[id]/route")],
  ["POST", () => import("@/app/api/g/[slug]/admin/members/[id]/recovery/route")],
  ["GET", () => import("@/app/api/g/[slug]/admin/invitations/route")],
  ["POST", () => import("@/app/api/g/[slug]/admin/invitations/route")],
  ["DELETE", () => import("@/app/api/g/[slug]/admin/invitations/[id]/route")],
  ["GET", () => import("@/app/api/g/[slug]/admin/selections/route")],
  ["POST", () => import("@/app/api/g/[slug]/admin/selections/draw/route")],
  ["POST", () => import("@/app/api/g/[slug]/admin/selections/choose/route")],
  ["POST", () => import("@/app/api/g/[slug]/admin/screenings/[id]/postpone/route")],
  ["POST", () => import("@/app/api/g/[slug]/admin/screenings/[id]/watched/route")],
  ["POST", () => import("@/app/api/g/[slug]/admin/screenings/[id]/cancel/route")],
] as const;

describe("admin APIs with a MEMBER session", () => {
  it.each(routes)("%s returns 403", async (method, load) => {
    const route = await load();
    const handler = (route as Record<string, unknown>)[method] as (
      request: Request,
      context: unknown,
    ) => Promise<Response>;
    const request = new Request("http://localhost:3100/api/g/beta/admin/test", {
      method,
      headers: { origin: "http://localhost:3100", "content-type": "application/json" },
      ...(method === "GET" ? {} : { body: "{}" }),
    });
    guards.slugs.length = 0;
    const response = await handler(request, {
      params: Promise.resolve({ slug: "beta", id: crypto.randomUUID(), feature: "STATS" }),
    });
    // The slug of the URL, not anything else, is what the guard is asked about.
    expect(guards.slugs).toEqual(["beta"]);
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe("FORBIDDEN");
  });
});
