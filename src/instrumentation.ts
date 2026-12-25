import * as Sentry from "@sentry/nextjs";
import { localServiceUrls } from "@/lib/env/local-hosts";
import { parseServerEnv } from "@/lib/env/schema";
import { sentryDsn, sharedSentryOptions } from "@/lib/monitoring/sentry-options";

// Skipped during `next build`, which runs without secrets.
export function register() {
  if (
    process.env.NEXT_RUNTIME !== "nodejs" ||
    process.env.NEXT_PHASE === "phase-production-build"
  ) {
    return;
  }
  // First, so a configuration error below is reported too. Off without a DSN.
  Sentry.init({
    ...sharedSentryOptions(
      sentryDsn(process.env.NEXT_PUBLIC_SENTRY_DSN),
      process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || process.env.VERCEL_ENV,
    ),
    integrations: (defaults) => [
      ...defaults.filter(
        (integration) =>
          integration.name !== "Http" && !DROPPED_SERVER_INTEGRATIONS.has(integration.name),
      ),
      // Still needed to keep each request's data apart, but without sessions (an extra envelope
      // every minute) and without request bodies (passwords, form fields, tokens).
      Sentry.httpIntegration({
        disableIncomingRequestSpans: true,
        spans: false,
        sessions: false,
        maxRequestBodySize: "none",
      }),
    ],
  });
  // The local environment and the end-to-end tests run a production build on the fake services.
  const checked = process.env.NODE_ENV === "production" && process.env.ALLOW_LOCAL_SERVICES !== "1";
  const local = checked ? localServiceUrls(process.env) : [];
  if (local.length > 0) {
    throw new Error(
      `Refusing to start in production: ${local.join(", ")} point at this machine. Those are the fake services of the local environment.`,
    );
  }
  const result = parseServerEnv(process.env);
  if (result.ok) {
    return;
  }
  const message = `Invalid configuration (see .env.example):\n${result.issues.map((issue) => `  - ${issue}`).join("\n")}`;
  if (process.env.NODE_ENV === "production") {
    throw new Error(message);
  }
  // In development, warn instead of failing so the app starts before external services are set up.
  console.warn(message);
}

/**
 * Defaults an error report does not need. `LocalVariablesAsync` would send the values of local
 * variables (tokens, personal data); `ProcessSession` sends sessions, which the free plan does not
 * need; the rest instrument things this app does not use.
 */
const DROPPED_SERVER_INTEGRATIONS = new Set([
  "LocalVariablesAsync",
  "ProcessSession",
  "Modules",
  "ConversationId",
  "ChildProcess",
  "WorkerThreads",
  "Express",
  "Fastify",
  "Hapi",
  "Hono",
  "Koa",
  "Nitro",
]);

/** Errors a page, a route or a server action did not catch; the API and actions report their own. */
export const onRequestError = Sentry.captureRequestError;
