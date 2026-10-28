import { POST as forwardToSentry } from "@sentry/nextjs/tunnel";
import { handleApi } from "@/lib/api/respond";

export const dynamic = "force-dynamic";

/**
 * The browser's Sentry events, forwarded to Sentry from our origin: the CSP keeps
 * `connect-src 'self'` and ad blockers do not drop them. The handler forwards only envelopes for
 * the server's own DSN, without the request's headers or cookies; the origin check keeps other
 * sites from spending the quota through it.
 */
export function POST(request: Request) {
  return handleApi(request, { mutating: true }, () => forwardToSentry(request));
}
