import { describe, expect, it, vi } from "vitest";
import { withCatalogCache } from "@/lib/tmdb/cache";
import type { TmdbClient } from "@/lib/tmdb/types";

function fakeClient(overrides: Partial<TmdbClient> = {}): TmdbClient {
  return {
    searchMovies: vi.fn(),
    getMovieDetails: vi.fn(),
    getMovieWatchProviders: vi.fn(),
    getAvailableProviders: vi.fn(async () => [{ id: 8, name: "Netflix", logoPath: null }]),
    getGenres: vi.fn(async () => [{ id: 878, name: "Fantascienza" }]),
    discoverMovies: vi.fn(),
    ...overrides,
  };
}

describe("withCatalogCache", () => {
  it("fetches the provider catalog once per region and day", async () => {
    let clock = 0;
    const inner = fakeClient();
    const client = withCatalogCache(inner, { ttlMs: 1000, now: () => clock });

    await client.getAvailableProviders("IT");
    await client.getAvailableProviders("it");
    expect(inner.getAvailableProviders).toHaveBeenCalledTimes(1);

    await client.getAvailableProviders("FR");
    expect(inner.getAvailableProviders).toHaveBeenCalledTimes(2);

    clock = 1001;
    await client.getAvailableProviders("IT");
    expect(inner.getAvailableProviders).toHaveBeenCalledTimes(3);
  });

  it("shares one request between simultaneous callers", async () => {
    const inner = fakeClient();
    const client = withCatalogCache(inner);
    await Promise.all([
      client.getAvailableProviders("IT"),
      client.getAvailableProviders("IT"),
      client.getGenres(),
      client.getGenres(),
    ]);
    expect(inner.getAvailableProviders).toHaveBeenCalledTimes(1);
    expect(inner.getGenres).toHaveBeenCalledTimes(1);
  });

  it("does not cache a failure", async () => {
    const getGenres = vi
      .fn()
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValue([{ id: 1, name: "Azione" }]);
    const client = withCatalogCache(fakeClient({ getGenres }));
    await expect(client.getGenres()).rejects.toThrow("down");
    expect(await client.getGenres()).toEqual([{ id: 1, name: "Azione" }]);
    expect(getGenres).toHaveBeenCalledTimes(2);
  });

  it("passes everything else straight through", async () => {
    const getMovieWatchProviders = vi.fn(async () => []);
    const client = withCatalogCache(fakeClient({ getMovieWatchProviders }));
    await client.getMovieWatchProviders(1, "IT");
    await client.getMovieWatchProviders(1, "IT");
    expect(getMovieWatchProviders).toHaveBeenCalledTimes(2);
  });
});
