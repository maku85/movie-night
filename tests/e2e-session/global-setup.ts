import { execSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium, type FullConfig } from "@playwright/test";
import { authFile, PASSWORD, reseed } from "./support";

// Starts the local services, loads the "full" scenario, then signs in through the real login form
// as each user and keeps the session, so the tests open pages the way a person would.
export default async function globalSetup(config: FullConfig) {
  const compose = "docker compose -f docker-compose.local.yml";
  execSync(`${compose} up -d --wait`, { stdio: "inherit" });
  execSync("node tests/local/with-env.mjs drizzle-kit migrate", { stdio: "inherit" });
  reseed("full");

  const baseURL = config.projects[0].use.baseURL;
  mkdirSync("tests/local/.auth", { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const username of ["anna", "marco", "giulia", "ospite"]) {
      const context = await browser.newContext({ baseURL });
      const page = await context.newPage();
      await page.goto("/login");
      await page.getByLabel("Nome utente").fill(username);
      await page.getByLabel("Password").fill(PASSWORD);
      await page.getByRole("button", { name: "Accedi" }).click();
      await page.waitForURL((url) => !url.pathname.startsWith("/login"));
      await context.storageState({ path: authFile(username) });
      await context.close();
    }
  } finally {
    await browser.close();
  }
}
