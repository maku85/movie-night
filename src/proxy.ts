import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth/server";
import { buildCsp, createNonce } from "@/lib/csp";
import { LAST_GROUP_COOKIE, lastGroupCookieFor } from "@/lib/group-landing";

// Pages that need no session: sign-in, invitation links. They still get the CSP below.
const PUBLIC_PAGE = /^\/(login|register|invite)(\/|$)/;

// Sets the Content-Security-Policy and, for pages behind a session, checks that one exists.
// Membership and roles are verified on the server by the guards in src/lib/auth/guards.ts, never here.
export default async function proxy(incoming: NextRequest) {
  const nonce = createNonce();
  const csp = buildCsp(nonce, { dev: process.env.NODE_ENV === "development" });
  // Next.js takes the nonce from the request header; the rest of the chain sees the same request.
  const headers = new Headers(incoming.headers);
  headers.set("content-security-policy", csp);
  headers.set("x-nonce", nonce);
  const request = new NextRequest(incoming, { headers });

  const response = PUBLIC_PAGE.test(request.nextUrl.pathname)
    ? NextResponse.next({ request: { headers } })
    : await getAuth().middleware({ loginUrl: "/login" })(request);
  response?.headers.set("content-security-policy", csp);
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

// Not matched: build files, auth endpoints, PWA files. `api/` is excluded because each API route
// authenticates itself and answers with JSON instead of redirecting.
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/|manifest.webmanifest|sw.js|icons/).*)"],
};
