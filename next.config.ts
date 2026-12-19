import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The default bottom-left spot covers the "Home" item of the mobile bar.
  devIndicators: { position: "top-right" },
  // The local environment (tests/local) sets this so its dev server does not collide with a
  // normal `pnpm dev`: Next allows one dev server per build directory.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    // Posters and provider logos are served by TMDB's CDN; the logo for the credits is on its site.
    remotePatterns: [
      { protocol: "https", hostname: "image.tmdb.org", pathname: "/t/p/**" },
      { protocol: "https", hostname: "www.themoviedb.org", pathname: "/assets/**" },
    ],
  },
  async redirects() {
    return [
      // Older address of the screening page; a config redirect answers 308 without rendering.
      { source: "/admin/screening", destination: "/admin/selections", permanent: true },
    ];
  },
  async headers() {
    return [
      {
        // Nobody embeds the app: an admin action inside someone else's frame is clickjacking. Pages
        // get the full, nonce-based policy from src/proxy.ts (src/lib/csp.ts); this one also covers
        // what the proxy does not match (API, static files).
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        // The token is in the URL: keep it out of Referer headers and caches.
        source: "/invite/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
};

// Sentry reports errors only (src/lib/monitoring). At build time it uploads the source maps, so
// browser stack traces are readable, then deletes them from the output so they are not served. With
// no SENTRY_AUTH_TOKEN (local, tests) nothing is uploaded and no source map is generated.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  sourcemaps: {
    injectDebugIds: Boolean(process.env.SENTRY_AUTH_TOKEN),
    // Removed from the output even if the upload fails or does not run.
    delete: true,
  },
  // What the free plan does not use is left out of the bundle.
  bundleSizeOptimizations: {
    excludeDebugStatements: true,
    excludeTracing: true,
    excludeReplayIframe: true,
    excludeReplayShadowDom: true,
    excludeReplayWorker: true,
  },
  // Server dependencies are instrumented at build time for tracing, which is off.
  buildTimeInstrumentation: false,
  // Route transitions are tracked for tracing only.
  suppressOnRouterTransitionStartWarning: true,
  telemetry: false,
  silent: !process.env.CI,
});
