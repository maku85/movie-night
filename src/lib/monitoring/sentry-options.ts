import type * as Sentry from "@sentry/nextjs";
import type { Breadcrumb, ErrorEvent, ExhaustiveDataCollection } from "@sentry/nextjs";
import { z } from "zod";

// Shared by the server (src/instrumentation.ts) and the browser (src/instrumentation-client.ts).
// The free plan counts every event, so only errors are sent: no tracing, replays, profiles, logs
// or sessions, and nothing that is expected or that the app cannot fix.

/** Where the browser sends its events: our own origin, so the CSP stays `connect-src 'self'`. */
export const SENTRY_TUNNEL = "/api/monitoring";

/** The DSN is public by design (it is in every browser event); an invalid one disables Sentry. */
export function sentryDsn(value: string | undefined): string | undefined {
  const parsed = z.url().safeParse(value?.trim());
  return parsed.success ? parsed.data : undefined;
}

const REDACTED = "[redacted]";
// Invitation and recovery tokens travel in the path; anything token-like is masked wherever it is.
const TOKEN_IN_PATH = /\/invite\/[^/?#\s]+/g;
// Tokens are 43 base64url characters, hashes 64 hex digits: long, with letters and digits. Names
// such as SQL constraints are long too but have no digits, so they stay readable.
const LONG_TOKEN =
  /(?<![A-Za-z0-9_-])(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{24,}/g;
// Drizzle puts the bound values of a failed query after "params:"; they can be anything.
const QUERY_PARAMS = /\n?\s*params:[\s\S]*$/;

export function scrubText(text: string): string {
  return text
    .replace(QUERY_PARAMS, ` params: ${REDACTED}`)
    .replace(TOKEN_IN_PATH, "/invite/[token]")
    .replace(LONG_TOKEN, REDACTED);
}

/** A URL without its query and fragment (they may hold tokens), and with tokens masked. */
export function scrubUrl(url: string): string {
  return scrubText(url.replace(/[?#].*$/, ""));
}

/**
 * Keeps what a bug report needs (error, stack, route, browser) and drops what may identify
 * someone or leak a secret: headers, cookies, bodies, query strings, user data.
 */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  if (event.request) {
    // The user agent is kept: Sentry reads the browser and the system from it.
    const userAgent = Object.entries(event.request.headers ?? {}).find(
      ([name]) => name.toLowerCase() === "user-agent",
    )?.[1];
    event.request = {
      ...(event.request.url ? { url: scrubUrl(event.request.url) } : {}),
      ...(event.request.method ? { method: event.request.method } : {}),
      ...(userAgent ? { headers: { "User-Agent": userAgent } } : {}),
    };
  }
  delete event.user;
  if (event.message) event.message = scrubText(event.message);
  if (event.transaction) event.transaction = scrubUrl(event.transaction);
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = scrubText(exception.value);
  }
  event.breadcrumbs = event.breadcrumbs?.map(scrubBreadcrumb);
  return event;
}

export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  const data = breadcrumb.data ? { ...breadcrumb.data } : undefined;
  for (const key of ["url", "from", "to"]) {
    if (data && typeof data[key] === "string") data[key] = scrubUrl(data[key]);
  }
  return {
    ...breadcrumb,
    ...(breadcrumb.message ? { message: scrubText(breadcrumb.message) } : {}),
    ...(data ? { data } : {}),
  };
}

/** Noise the app cannot act on: a dropped connection, an extension, a browser quirk. */
export const IGNORED_ERRORS = [
  "ResizeObserver loop limit exceeded",
  "ResizeObserver loop completed with undelivered notifications",
  "Failed to fetch",
  "Load failed",
  "NetworkError when attempting to fetch resource",
  "The operation was aborted",
  "AbortError",
  "Non-Error promise rejection captured",
];

export const DENIED_URLS = [
  /^chrome-extension:\/\//,
  /^moz-extension:\/\//,
  /^safari-(web-)?extension:\/\//,
];

/**
 * What the SDK may collect: only the user agent, which tells the browser and the system. Every
 * category defaults to on, also those a later SDK version adds: `ExhaustiveDataCollection` fails the
 * build until each new one is decided here.
 */
export const DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: { allow: ["user-agent"] },
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  // Source code around each frame, not data: it keeps stack traces readable.
  frameContextLines: 5,
} satisfies ExhaustiveDataCollection;

/** The options both sides share. Without a DSN the SDK stays off and sends nothing. */
export function sharedSentryOptions(dsn: string | undefined, environment: string | undefined) {
  // `satisfies` rejects options the SDK no longer has, which a spread into `init` would let through.
  return {
    dsn,
    enabled: dsn !== undefined,
    environment: environment ?? "development",
    dataCollection: DATA_COLLECTION,
    // No tracing: leaving `tracesSampleRate` unset turns it off (and the build strips its code).
    maxBreadcrumbs: 20,
    ignoreErrors: IGNORED_ERRORS,
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
  } satisfies Parameters<typeof Sentry.init>[0];
}
