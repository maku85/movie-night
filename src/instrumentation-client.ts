import * as Sentry from "@sentry/nextjs";
import {
  DENIED_URLS,
  SENTRY_TUNNEL,
  sentryDsn,
  sharedSentryOptions,
} from "@/lib/monitoring/sentry-options";

/** Not needed to report errors; `BrowserSession` would send a session on every page load. */
const DROPPED_BROWSER_INTEGRATIONS = new Set(["BrowserSession", "ConversationId"]);

// The DSN is inlined at build time and is public by design; without it nothing is sent.
Sentry.init({
  ...sharedSentryOptions(
    sentryDsn(process.env.NEXT_PUBLIC_SENTRY_DSN),
    process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || process.env.NEXT_PUBLIC_VERCEL_ENV,
  ),
  tunnel: SENTRY_TUNNEL,
  denyUrls: DENIED_URLS,
  integrations: (defaults) =>
    defaults.filter((integration) => !DROPPED_BROWSER_INTEGRATIONS.has(integration.name)),
});
