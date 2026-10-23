import type { NextRequest } from "next/server";
import { getAuth } from "@/lib/auth/server";

// Only checks that a session exists. Membership and roles are verified on the server by the
// guards in src/lib/auth/guards.ts, never here.
export default function proxy(request: NextRequest) {
  return getAuth().middleware({ loginUrl: "/login" })(request);
}

// Public: sign-in pages, invitation links, auth endpoints, PWA files. `api/` is excluded because
// each API route authenticates itself and answers with JSON instead of redirecting.
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/|login|register|invite|manifest.webmanifest|sw.js|icons/).*)",
  ],
};
