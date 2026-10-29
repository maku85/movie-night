import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { type BrowserContextOptions, expect, test } from "@playwright/test";
import { authFile, inGroup, PASSWORD, reseed } from "./support";

// Bugs found by opening the pages with a session (24 Oct 2026 review), now fixed. Buttons that
// overflow at 360 px are checked on every page in a11y.spec.ts.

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

test.describe("1.3 pages open after the 5-minute session cache has expired", () => {
  // Found in production (28 Oct 2026): with the cache gone, Neon Auth asked its server while the
  // page rendered and wrote the cookies it got back, which Next forbids, so the page failed.
  test("the Home and the sign-in page render instead of failing", async ({ browser }) => {
    reseed("full");
    const state = JSON.parse(readFileSync(authFile("anna"), "utf8")) as Exclude<
      BrowserContextOptions["storageState"],
      string | undefined
    >;
    state.cookies = state.cookies.filter((cookie) => !cookie.name.includes("session_data"));
    for (const path of [inGroup(), "/login"]) {
      const context = await browser.newContext({ storageState: state });
      const page = await context.newPage();
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      await expect(page.getByText("Qualcosa è andato storto")).toHaveCount(0);
      await context.close();
    }
  });
});

test.describe("1.5 the streaming services page starts from what is saved, and saves a change", () => {
  test.use({ storageState: authFile("anna") });

  // The services were a form's payload and its starting values at once (29 Oct 2026); they are
  // now only starting values. This checks the round trip.
  test("an unticked service stays unticked after saving and reloading", async ({ page }) => {
    reseed("full");
    await page.goto(inGroup("/admin/providers"));
    const services = page.getByRole("group", { name: "Servizi streaming" });
    await expect(services.getByRole("checkbox").first()).toBeVisible();
    const ticked = services.getByRole("checkbox", { checked: true });
    const before = await ticked.count();
    expect(before).toBeGreaterThan(1);
    // A fixed box: "the first ticked one" would be the next one once this is unticked.
    const value = await services.locator("input:checked").first().getAttribute("value");
    await services.locator(`label:has(input[value="${value}"])`).click();
    await expect(services.locator(`input[value="${value}"]`)).not.toBeChecked();
    await page.getByRole("button", { name: "Salva servizi" }).click();
    await expect(page.getByText("Servizi salvati")).toBeVisible();
    await page.reload();
    await expect(ticked).toHaveCount(before - 1);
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
