import { defineConfig, devices } from "@playwright/test";

// End-to-end tests with a signed-in session, on the local environment (tests/local): real
// Postgres, fake Neon Auth, fake TMDB, the seeded "full" scenario. Run: pnpm test:e2e:session
// (needs Docker). Separate from playwright.config.ts, whose server has no way to sign in.
const port = 3101;
const run = (command: string) => `node tests/local/with-env.mjs ${command}`;

export default defineConfig({
  testDir: "tests/e2e-session",
  globalSetup: "./tests/e2e-session/global-setup.ts",
  // One worker, files in name order: the files that change the data put the "full" scenario back.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  timeout: 60_000,
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "on-first-retry",
  },
  projects: [
    // 360 px is the narrowest phone the app supports.
    { name: "mobile", use: { ...devices["Pixel 7"], viewport: { width: 360, height: 740 } } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    // Production build with Turbopack (a webpack build leaves Tailwind unprocessed), in its own
    // directory so it does not replace the build of the other suite.
    command: `${run("next build")} && ${run(`next start --port ${port}`)}`,
    url: `http://localhost:${port}/login`,
    // REUSE_SERVER=1 skips the build when iterating on a test against a server already up.
    reuseExistingServer: Boolean(process.env.REUSE_SERVER),
    timeout: 240_000,
    env: { LOCAL_PORT: String(port) },
  },
});
