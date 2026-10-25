import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { expect, test } from "@playwright/test";
import { authFile, inGroup, PASSWORD, reseed } from "./support";

// Bugs found by opening the pages with a session (docs/ANALISI-APP-2026-10-24.md, section 1), now
// fixed. Bug 1.3 (buttons that overflow at 360 px) is checked on every page in a11y.spec.ts.

test.afterAll(() => reseed("full"));

test.describe("1.1 the theme can be announced", () => {
  test.use({ storageState: authFile("anna") });

  test("the Proiezione page has the form to announce or change the theme", async ({ page }) => {
    reseed("theme");
    await page.goto(inGroup("/admin/selections"));
    await expect(page.getByRole("button", { name: /Annuncia il tema|Cambia il tema/ })).toBeVisible(
      {
        timeout: 5000,
      },
    );
  });
});

test.describe("1.2 the name typed in the setup is saved", () => {
  test("the profile shows it after the group is created", async ({ page }) => {
    reseed("empty");
    const secret = parseEnv(readFileSync(".env.localdev", "utf8")).BOOTSTRAP_SECRET ?? "";
    const username = `setup${Date.now() % 1_000_000}`;

    await page.goto("/register");
    await page.getByLabel("Nome utente").fill(username);
    await page.getByLabel("Nome visibile").fill("Nome iniziale");
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Crea account" }).click();
    await page.waitForURL((url) => !url.pathname.startsWith("/register"));

    await page.goto("/setup");
    await page.getByLabel("Nome del gruppo").fill("Gruppo di prova");
    await page.getByLabel("Il tuo nome").fill("Nome dal setup");
    await page.getByLabel("Codice di configurazione").fill(secret);
    await page.getByRole("button", { name: "Crea il gruppo" }).click();
    await page.waitForURL((url) => /^\/g\/[a-z2-9]{8}$/.test(url.pathname));

    await page.goto("/profile");
    await expect(page.getByLabel("Nome visibile agli altri")).toHaveValue("Nome dal setup");
  });
});

test.describe("1.4 the old screening address redirects without rendering", () => {
  test.use({ storageState: authFile("anna") });

  test("/admin/screening answers 308 to /admin/selections", async ({ request }) => {
    const response = await request.get("/admin/screening", { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toContain("/admin/selections");
  });
});
