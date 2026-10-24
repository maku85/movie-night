const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/** True when the URL points at this machine (the local Docker environment). */
export function isLocalUrl(value: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(value).hostname);
  } catch {
    return false;
  }
}

const SERVICE_URLS = ["DATABASE_URL", "NEON_AUTH_BASE_URL", "TMDB_API_BASE_URL"] as const;

/**
 * The service URLs that point at this machine. On Vercel there must be none: the local
 * environment (tests/local) replaces Neon, Neon Auth and TMDB with fake servers, and a deploy
 * configured with them would run with no real authentication.
 */
export function localServiceUrls(env: Record<string, string | undefined>): string[] {
  return SERVICE_URLS.filter((name) => {
    const value = env[name];
    return value !== undefined && value !== "" && isLocalUrl(value);
  });
}
