import type { Genre, ProviderInfo, TmdbClient } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

type Entry<T> = { value: T; expiresAt: number };

/**
 * Wraps a client so the provider catalog and the genre list, which almost never change, are
 * fetched at most once a day per server instance. Failures are never cached.
 */
export function withCatalogCache(
  client: TmdbClient,
  { ttlMs = DAY_MS, now = Date.now }: { ttlMs?: number; now?: () => number } = {},
): TmdbClient {
  const providers = new Map<string, Entry<ProviderInfo[]>>();
  const inFlightProviders = new Map<string, Promise<ProviderInfo[]>>();
  let genres: Entry<Genre[]> | undefined;
  let inFlightGenres: Promise<Genre[]> | undefined;

  return {
    ...client,

    async getAvailableProviders(region) {
      const key = region.toUpperCase();
      const hit = providers.get(key);
      if (hit && hit.expiresAt > now()) {
        return hit.value;
      }
      let pending = inFlightProviders.get(key);
      if (!pending) {
        pending = client.getAvailableProviders(key).finally(() => inFlightProviders.delete(key));
        inFlightProviders.set(key, pending);
      }
      const value = await pending;
      providers.set(key, { value, expiresAt: now() + ttlMs });
      return value;
    },

    async getGenres() {
      if (genres && genres.expiresAt > now()) {
        return genres.value;
      }
      if (!inFlightGenres) {
        inFlightGenres = client.getGenres().finally(() => {
          inFlightGenres = undefined;
        });
      }
      const value = await inFlightGenres;
      genres = { value, expiresAt: now() + ttlMs };
      return value;
    },
  };
}
