import "server-only";

import { createNeonAuth } from "@neondatabase/auth/next/server";
import { getServerEnv } from "@/lib/env/server";

type NeonAuth = ReturnType<typeof createNeonAuth>;

// Created lazily: the build runs without secrets. Cached on globalThis for dev hot reloads.
const globalForAuth = globalThis as typeof globalThis & { __movieNightAuth?: NeonAuth };

export function getAuth(): NeonAuth {
  if (!globalForAuth.__movieNightAuth) {
    const env = getServerEnv();
    globalForAuth.__movieNightAuth = createNeonAuth({
      baseUrl: env.NEON_AUTH_BASE_URL,
      cookies: {
        secret: env.NEON_AUTH_COOKIE_SECRET,
        // `lax` keeps the session when an invitation link is opened from another site.
        sameSite: "lax",
      },
    });
  }
  return globalForAuth.__movieNightAuth;
}
