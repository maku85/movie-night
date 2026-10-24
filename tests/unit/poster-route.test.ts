import { afterEach, describe, expect, it, vi } from "vitest";
import { DomainError } from "@/lib/errors";

const getCurrentScreening = vi.fn();
const requireGroupMemberApi = vi.fn();

vi.mock("@/lib/auth/guards", () => ({
  requireGroupMemberApi: () => requireGroupMemberApi(),
  actorOf: () => ({ profileId: "p", groupId: "g" }),
}));
vi.mock("@/lib/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/env/server", () => ({ getServerEnv: () => ({ APP_URL: "http://localhost:3100" }) }));
vi.mock("@/services/screening-service", () => ({
  getCurrentScreening: (...args: unknown[]) => getCurrentScreening(...args),
}));

const context = { params: Promise.resolve({ slug: "beta" }) };
const request = () => new Request("http://localhost:3100/api/g/beta/screenings/current/poster");

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("GET /api/screenings/current/poster", () => {
  it("needs a session", async () => {
    requireGroupMemberApi.mockRejectedValue(new DomainError("UNAUTHENTICATED", "Sign in"));
    const { GET } = await import("@/app/api/g/[slug]/screenings/current/poster/route");
    expect((await GET(request(), context)).status).toBe(401);
    expect(getCurrentScreening).not.toHaveBeenCalled();
  });

  it("answers 404 when there is no screening or no poster", async () => {
    requireGroupMemberApi.mockResolvedValue({});
    const { GET } = await import("@/app/api/g/[slug]/screenings/current/poster/route");
    getCurrentScreening.mockResolvedValue(null);
    expect((await GET(request(), context)).status).toBe(404);
    getCurrentScreening.mockResolvedValue({ movie: { posterPath: null } });
    expect((await GET(request(), context)).status).toBe(404);
  });

  it("fetches the stored path only and returns the image", async () => {
    requireGroupMemberApi.mockResolvedValue({});
    getCurrentScreening.mockResolvedValue({ movie: { posterPath: "/abc.jpg" } });
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("img", { headers: { "content-type": "image/jpeg" } }));
    const { GET } = await import("@/app/api/g/[slug]/screenings/current/poster/route");
    const response = await GET(request(), context);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe("https://image.tmdb.org/t/p/w500/abc.jpg");
  });

  it("answers 503 when TMDB's CDN fails or sends something that is not an image", async () => {
    requireGroupMemberApi.mockResolvedValue({});
    getCurrentScreening.mockResolvedValue({ movie: { posterPath: "/abc.jpg" } });
    const { GET } = await import("@/app/api/g/[slug]/screenings/current/poster/route");
    const fetchMock = vi.spyOn(globalThis, "fetch");
    fetchMock.mockRejectedValueOnce(new Error("network"));
    expect((await GET(request(), context)).status).toBe(503);
    fetchMock.mockResolvedValueOnce(
      new Response("<html>", { headers: { "content-type": "text/html" } }),
    );
    expect((await GET(request(), context)).status).toBe(503);
  });
});
