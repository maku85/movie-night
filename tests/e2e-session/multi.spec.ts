import { expect, test } from "@playwright/test";
import { authFile, inGroup, reseed, SECOND_GROUP_SLUG } from "./support";

// Two groups, one account in both (MG-3, MG-4): the group is in the URL, a stranger gets the same
// 404 as for a group that does not exist, and the role is the one of that group.
test.beforeAll(() => reseed("multi"));
test.afterAll(() => reseed("full"));

const SECOND = `/g/${SECOND_GROUP_SLUG}`;

test.describe("anna: admin of the first group, member of the second", () => {
  test.use({ storageState: authFile("anna") });

  test("opens both groups, each under its own address", async ({ page }) => {
    await page.goto(inGroup());
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.goto(SECOND);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(SECOND);
  });

  test("is an admin where she is one, and not in the other", async ({ page }) => {
    const first = await page.goto(inGroup("/admin"));
    expect(first?.status()).toBe(200);
    expect(new URL(page.url()).pathname).toBe(inGroup("/admin"));

    // A member is sent away from the administration; the redirect can arrive after the first
    // bytes, so wait for it instead of reading the address right after the request.
    await page.goto(`${SECOND}/admin/members`);
    await page.waitForURL((url) => !url.pathname.includes("/admin"));
    await expect(page.getByRole("navigation", { name: "Amministrazione" })).toHaveCount(0);
  });

  test("the navigation of a group stays in that group", async ({ page }) => {
    await page.goto(SECOND);
    const hrefs = await page
      .locator("nav[aria-label='Navigazione principale'] a")
      .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
    expect(hrefs).toContain(`${SECOND}/catalog`);
    expect(hrefs.filter((href) => href?.includes("cinema-del-venerdi"))).toEqual([]);
  });
});

test.describe("giulia: member of the first group only", () => {
  test.use({ storageState: authFile("giulia") });

  test("gets a 404 on the other group, as for one that does not exist", async ({
    page,
    request,
  }) => {
    const other = await page.goto(SECOND);
    expect(other?.status()).toBe(404);
    const missing = await page.goto("/g/does-not-exist");
    expect(missing?.status()).toBe(404);

    for (const path of ["/catalog", "/admin/members", "/watchlist"]) {
      expect((await page.goto(`${SECOND}${path}`))?.status(), path).toBe(404);
    }
    const api = await request.get(`/api${SECOND}/screenings/current`);
    expect(api.status()).toBe(404);
    expect((await api.json()).code).toBe("NOT_FOUND");
    const missingApi = await request.get("/api/g/does-not-exist/screenings/current");
    expect(missingApi.status()).toBe(404);
  });
});

test.describe("ospite: member of the second group only", () => {
  test.use({ storageState: authFile("ospite") });

  test("lands in the group they belong to, and not in the first", async ({ page }) => {
    await page.goto("/");
    expect(new URL(page.url()).pathname).toBe(SECOND);
    expect((await page.goto(inGroup()))?.status()).toBe(404);
  });
});

test.describe("addresses from before the group was in the URL", () => {
  test.use({ storageState: authFile("marco") });

  test("lead to the same page of the group `/` opens", async ({ page }) => {
    await page.goto("/watchlist?view=shared");
    expect(new URL(page.url()).pathname).toMatch(/^\/g\/[^/]+\/watchlist$/);
    expect(new URL(page.url()).search).toBe("?view=shared");
    expect((await page.goto("/wp-login.php"))?.status()).toBe(404);
  });
});
