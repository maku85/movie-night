import { type Browser, expect, type Page, test } from "@playwright/test";
import { authFile, inGroup, PASSWORD, reseed, SECOND_GROUP_SLUG } from "./support";

// Joining through an invitation link (F3-10, MG-6): a brand-new account, an account that already
// belongs to another group, and a member who opens the link again.
test.skip(({ isMobile }) => isMobile, "one run is enough");

test.beforeAll(() => reseed("multi"));
test.afterAll(() => reseed("full"));

async function createLink(browser: Browser, use: object, admin: string, groupPath: string) {
  const context = await browser.newContext({ ...use, storageState: authFile(admin) });
  const page = await context.newPage();
  await page.goto(`${groupPath}/admin/invitations`);
  await page.getByRole("button", { name: "Crea invito" }).click();
  const link = await page.getByLabel("Link").inputValue();
  await context.close();
  return new URL(link).pathname;
}

async function signIn(page: Page, username: string, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Nome utente").fill(username);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Accedi" }).click();
}

test("a new account registers from the link and joins", async ({ browser }, testInfo) => {
  const use = testInfo.project.use;
  const link = await createLink(browser, use, "anna", inGroup());
  const context = await browser.newContext(use);
  const page = await context.newPage();

  await page.goto(link);
  await page.getByRole("link", { name: "Registrati" }).click();
  await page.getByLabel("Nome utente").fill(`nuovo${Date.now() % 1_000_000}`);
  await page.getByLabel("Nome visibile").fill("Nuovo");
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Crea account" }).click();
  await page.waitForURL((url) => url.pathname === link);
  await page.getByRole("button", { name: "Unisciti al gruppo" }).click();
  await page.waitForURL((url) => url.pathname === inGroup());
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await context.close();
});

test("someone who is in another group signs in from the link and joins this one", async ({
  browser,
}, testInfo) => {
  const use = testInfo.project.use;
  // ospite belongs to the second group only
  const link = await createLink(browser, use, "anna", inGroup());
  const context = await browser.newContext(use);
  const page = await context.newPage();

  await page.goto(link);
  await page.getByRole("link", { name: "Accedi" }).click();
  await page.getByLabel("Nome utente").fill("ospite");
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Accedi" }).click();
  await page.waitForURL((url) => url.pathname === link);
  await page.getByRole("button", { name: "Unisciti al gruppo" }).click();
  await page.waitForURL((url) => url.pathname === inGroup());

  await page.goto("/groups");
  await expect(page.getByRole("link", { name: "Cineforum del martedì" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Cinema del venerdì" })).toBeVisible();
  await context.close();
});

test("a member who opens a used link again lands in the group; anyone else is refused", async ({
  browser,
}, testInfo) => {
  const use = testInfo.project.use;
  // giulia is in the first group only; marco, admin of the second, invites her there
  const link = await createLink(browser, use, "marco", `/g/${SECOND_GROUP_SLUG}`);
  const context = await browser.newContext(use);
  const page = await context.newPage();

  await signIn(page, "giulia", link);
  await page.waitForURL((url) => url.pathname === link);
  await page.getByRole("button", { name: "Unisciti al gruppo" }).click();
  await page.waitForURL((url) => url.pathname === `/g/${SECOND_GROUP_SLUG}`);

  await page.goto(link);
  await page.waitForURL((url) => url.pathname === `/g/${SECOND_GROUP_SLUG}`);
  await expect(page.getByText("Invito non utilizzabile")).toHaveCount(0);
  await context.close();

  // Anyone else still gets the plain refusal.
  const anon = await browser.newContext(use);
  const anonPage = await anon.newPage();
  await anonPage.goto(link);
  await expect(anonPage.getByText("Invito non utilizzabile")).toBeVisible();
  await anon.close();
});
