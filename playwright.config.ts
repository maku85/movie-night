import { defineConfig, devices } from "@playwright/test";

const port = 3100;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "on-first-retry",
  },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    // The same build as production (Turbopack): a webpack build here leaves Tailwind unprocessed.
    command: `pnpm build && pnpm start --port ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    // Placeholders: the test server never connects to an external service.
    env: {
      DATABASE_URL: "postgresql://test:test@localhost:5432/test",
      TMDB_API_TOKEN: "test-token",
      APP_URL: `http://localhost:${port}`,
      BOOTSTRAP_SECRET: "test-bootstrap-secret-0123456789abcdef",
      NEON_AUTH_BASE_URL: "http://localhost:9999",
      NEON_AUTH_COOKIE_SECRET: "test-cookie-secret-0123456789abcdef-xyz",
      ALLOW_LOCAL_SERVICES: "1",
    },
  },
});
