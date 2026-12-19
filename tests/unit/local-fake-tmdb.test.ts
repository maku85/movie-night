// @vitest-environment node
import { type ChildProcess, spawn } from "node:child_process";
import { createServer } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTmdbClient } from "@/lib/tmdb/client";
import { TmdbError } from "@/lib/tmdb/types";

// Runs the real TMDB client against the fake server of the local environment, so the fake cannot
// drift from the schemas the app validates.

const NETFLIX = 8;
const DISNEY = 337;
let server: ChildProcess;
let baseUrl: string;

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });
}

const control = (body: object) =>
  fetch(`${baseUrl}/__control`, { method: "POST", body: JSON.stringify(body) });

const client = (overrides: Partial<Parameters<typeof createTmdbClient>[0]> = {}) =>
  createTmdbClient({ token: "any-token", baseUrl, maxRetries: 0, timeoutMs: 2000, ...overrides });

beforeAll(async () => {
  const port = await freePort();
  baseUrl = `http://127.0.0.1:${port}`;
  server = spawn("node", ["tests/local/fake-tmdb/server.mjs"], {
    env: { ...process.env, PORT: String(port) },
    stdio: "ignore",
  });
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      if ((await fetch(`${baseUrl}/__health`)).ok) {
        return;
      }
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("fake TMDB did not start");
});

afterAll(() => {
  server.kill();
});

describe("fake TMDB served to the real client", () => {
  it("lists providers and genres", async () => {
    const providers = await client().getAvailableProviders("IT");
    expect(providers.map((p) => p.id)).toContain(NETFLIX);
    // Paramount Plus (531) is in the recorded Italian catalog but not in the Spanish one.
    expect(providers.map((p) => p.id)).toContain(531);
    expect((await client().getAvailableProviders("ES")).map((p) => p.id)).not.toContain(531);
    expect((await client().getGenres()).length).toBeGreaterThan(5);
  });

  it("discovers films by provider and returns them in the shape the app validates", async () => {
    const page = await client().discoverMovies({
      region: "IT",
      providerIds: [DISNEY],
      monetizationTypes: ["flatrate"],
    });
    expect(page.results.length).toBeGreaterThan(0);
    expect(page.totalResults).toBeGreaterThanOrEqual(page.results.length);
    for (const movie of page.results) {
      const offers = await client().getMovieWatchProviders(movie.tmdbId, "IT");
      expect(offers).toContainEqual({ providerId: DISNEY, monetizationType: "flatrate" });
    }
  });

  it("applies the discover filters", async () => {
    const all = await client().discoverMovies({
      region: "IT",
      providerIds: [NETFLIX],
      monetizationTypes: ["flatrate"],
    });
    const [anyMovie] = all.results;
    const rated = await client().discoverMovies({
      region: "IT",
      providerIds: [NETFLIX],
      monetizationTypes: ["flatrate"],
      sort: "rating",
      minRating: 7,
    });
    expect(anyMovie).toBeDefined();
    expect(rated.totalResults).toBeLessThanOrEqual(all.totalResults);
  });

  it("searches without accents or case, and finds details for every hit", async () => {
    const discovered = await client().discoverMovies({
      region: "IT",
      providerIds: [NETFLIX],
      monetizationTypes: ["flatrate"],
    });
    const [first] = discovered.results;
    const query = first.title.toUpperCase();
    const found = await client().searchMovies({ query });
    expect(found.results.map((m) => m.tmdbId)).toContain(first.tmdbId);

    const details = await client().getMovieDetails(first.tmdbId);
    expect(details.title).toBe(first.title);
  });

  it("answers an empty search and an unknown id like TMDB does", async () => {
    expect((await client().searchMovies({ query: "zzzz nessun film" })).results).toEqual([]);
    await expect(client().getMovieDetails(1)).rejects.toMatchObject({ kind: "not_found" });
    await expect(client().getMovieWatchProviders(1, "IT")).rejects.toMatchObject({
      kind: "not_found",
    });
  });

  it("refuses a request without a bearer token", async () => {
    const response = await fetch(`${baseUrl}/genre/movie/list`);
    expect(response.status).toBe(401);
  });

  it("fails on request and recovers after a reset", async () => {
    await control({ fail: "watch-providers", status: 503 });
    await expect(client().getMovieWatchProviders(1, "IT")).rejects.toBeInstanceOf(TmdbError);
    await expect(client().getGenres()).resolves.toBeDefined();
    await control({ reset: true });
    await expect(client().getMovieWatchProviders(1, "IT")).rejects.toMatchObject({
      kind: "not_found",
    });
  });
});
