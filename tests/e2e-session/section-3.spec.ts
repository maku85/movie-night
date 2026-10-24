import { expect, test } from "@playwright/test";
import { authFile, inGroup, reseed } from "./support";

// Two pieces of docs/ANALISI-APP-2026-10-24.md, section 3, that only show up with a session: the
// Home page asking for a vote after the evening (3.1) and the feature switches that save when
// they are moved (3.7). Both change data, so the "full" scenario is put back at the end.

test.skip(({ isMobile }) => isMobile, "one run is enough");

test.beforeAll(() => reseed("full"));
test.afterAll(() => reseed("full"));

test.describe("3.1 the Home page asks for a vote after the evening", () => {
  test("whoever was there is asked, votes, and is not asked again", async ({ browser }) => {
    const anna = await browser.newContext({ storageState: authFile("anna") });
    const marco = await browser.newContext({ storageState: authFile("marco") });
    const adminPage = await anna.newPage();
    const marcoPage = await marco.newPage();

    // In the seed Anna answered "yes" to the open evening and Marco "maybe".
    await adminPage.goto(inGroup("/admin/selections"));
    await adminPage.getByRole("button", { name: "Segna come visto" }).click();
    await adminPage
      .getByRole("alertdialog")
      .getByRole("button", { name: "Segna come visto" })
      .click();
    await expect(adminPage.getByText("Segnato come visto")).toBeVisible();

    await adminPage.goto(inGroup());
    await expect(adminPage.getByRole("heading", { name: /Com’era/ })).toBeVisible();
    // The page may not be hydrated yet, in which case React puts the radio back: retry.
    const four = adminPage.getByRole("radio", { name: "4 su 5" });
    await expect(async () => {
      await four.click({ force: true });
      await expect(four).toBeChecked({ timeout: 500 });
    }).toPass();
    await adminPage.getByRole("button", { name: "Salva il voto" }).click();
    await expect(adminPage.getByText("Voto salvato")).toBeVisible();
    await expect(adminPage.getByRole("heading", { name: /Com’era/ })).toHaveCount(0);

    await marcoPage.goto(inGroup());
    await expect(marcoPage.getByRole("heading", { name: "Film della settimana" })).toBeVisible();
    await expect(marcoPage.getByRole("heading", { name: /Com’era/ })).toHaveCount(0);

    await anna.close();
    await marco.close();
  });
});

test.describe("3.7 a feature switch saves when it is moved", () => {
  test.use({ storageState: authFile("anna") });

  test("no save button, the change sticks, and a refusal puts the switch back", async ({
    page,
  }) => {
    await page.goto(inGroup("/admin/features"));
    await expect(page.getByRole("button", { name: /^Salva: / })).toHaveCount(1);

    const wheel = page.getByRole("switch", { name: "Ruota dei generi" });
    await expect(wheel).not.toBeChecked();
    await wheel.click();
    await expect(page.getByText("Funzione salvata")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("switch", { name: "Ruota dei generi" })).toBeChecked();

    // The votes need attendance: turning it off is refused and the switch goes back.
    const attendance = page.getByRole("switch", { name: "Presenze" });
    await expect(attendance).toBeChecked();
    await attendance.click();
    await expect(attendance).toBeChecked();
    await page.reload();
    await expect(page.getByRole("switch", { name: "Presenze" })).toBeChecked();
  });
});
