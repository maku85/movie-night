import "server-only";

import { createNeonAuth } from "@neondatabase/auth/next/server";
import {
  createAuthServer,
  extractNeonAuthCookies,
  type RequestContext,
} from "@neondatabase/auth/server";
import { cookies, headers } from "next/headers";
import { getServerEnv } from "@/lib/env/server";

type NeonAuth = ReturnType<typeof createNeonAuth>;

// Created lazily: the build runs without secrets. Cached on globalThis for dev hot reloads.
const globalForAuth = globalThis as typeof globalThis & { __movieNightAuth?: NeonAuth };

/** How Next refuses a cookie written while a Server Component renders. */
const READ_ONLY_COOKIES = "Cookies can only be modified in a Server Action or Route Handler";

/**
 * Neon Auth's Next.js request context, except for one case. When `getSession()` runs while a page
 * renders and its 5-minute session cache has expired, the library asks the auth server and writes
 * the cookies it sends back: Next forbids that during rendering and the page fails. That write is
 * skipped instead. Nothing is lost: the proxy already sent the refreshed cookies on this response
 * for protected pages, and elsewhere the next request asks again. Writes from server actions and
 * route handlers, which sign people in and out, are allowed and go through as before.
 */
export async function nextRequestContext(): Promise<RequestContext> {
  const cookieStore = await cookies();
  const headerStore = await headers();
  return {
    getCookies: () => extractNeonAuthCookies(headerStore),
    setCookie(name, value, options) {
      try {
        cookieStore.set(name, value, options);
      } catch (error) {
        if (error instanceof Error && error.message.startsWith(READ_ONLY_COOKIES)) {
          return;
        }
        throw error;
      }
    },
    getHeader: (name) => headerStore.get(name) ?? null,
    getOrigin: () =>
      headerStore.get("origin") ||
      headerStore.get("referer")?.split("/").slice(0, 3).join("/") ||
      "",
    getFramework: () => "nextjs",
  };
}

export function getAuth(): NeonAuth {
  if (!globalForAuth.__movieNightAuth) {
    const env = getServerEnv();
    const config = {
      baseUrl: env.NEON_AUTH_BASE_URL,
      cookies: {
        secret: env.NEON_AUTH_COOKIE_SECRET,
        // `lax` keeps the session when an invitation link is opened from another site.
        sameSite: "lax" as const,
      },
    };
    // The route handler and the proxy middleware do not use the request context; every server
    // method (getSession, signIn, signOut...) comes from the server built on ours.
    const neonAuth = createNeonAuth(config);
    globalForAuth.__movieNightAuth = Object.assign(
      createAuthServer({
        baseUrl: config.baseUrl,
        context: nextRequestContext,
        cookieSecret: config.cookies.secret,
        sameSite: config.cookies.sameSite,
      }),
      { handler: neonAuth.handler, middleware: neonAuth.middleware },
    ) as NeonAuth;
  }
  return globalForAuth.__movieNightAuth;
}
