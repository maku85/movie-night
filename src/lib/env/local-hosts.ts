const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/** True when the URL points at this machine (the local Docker environment). */
export function isLocalUrl(value: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(value).hostname);
  } catch {
    return false;
  }
}

// Not DATABASE_URL: a Postgres on the same machine is a normal self-hosted setup.
const SERVICE_URLS = ["NEON_AUTH_BASE_URL", "TMDB_API_BASE_URL"] as const;

/**
 * The service URLs that point at this machine. In production there must be none: on this machine
 * they can only be the fake servers of the local environment (tests/local), and a deploy
 * configured with the fake sign-in would run with no real authentication.
 */
export function localServiceUrls(env: Record<string, string | undefined>): string[] {
  return SERVICE_URLS.filter((name) => {
    const value = env[name];
    return value !== undefined && value !== "" && isLocalUrl(value);
  });
}
