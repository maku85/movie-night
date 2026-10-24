import type { NextRequest } from "next/server";
import { getAuth } from "@/lib/auth/server";
import { LAST_GROUP_COOKIE, lastGroupCookieFor } from "@/lib/group-landing";

// Only checks that a session exists. Membership and roles are verified on the server by the
// guards in src/lib/auth/guards.ts, never here.
export default async function proxy(request: NextRequest) {
  const response = await getAuth().middleware({ loginUrl: "/login" })(request);
  // Remembers the last group opened, so `/` can lead back to it (MG-6). It decides nothing: it is
  // checked against the memberships on every use, so no database is needed here.
  // A prefetch is not an opening: a link to another group must not move the cookie.
  const prefetch =
    request.headers.has("next-router-prefetch") || request.headers.get("purpose") === "prefetch";
  const cookie = prefetch
    ? null
    : lastGroupCookieFor(request.nextUrl.pathname, request.cookies.get(LAST_GROUP_COOKIE)?.value);
  if (cookie && response) {
    response.cookies.set(cookie);
  }
  return response;
}

// Public: sign-in pages, invitation links, auth endpoints, PWA files. `api/` is excluded because
// each API route authenticates itself and answers with JSON instead of redirecting.
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/|login|register|invite|manifest.webmanifest|sw.js|icons/).*)",
  ],
};
