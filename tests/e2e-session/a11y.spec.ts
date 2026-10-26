import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { authFile, inGroup } from "./support";

// Collects what the Content-Security-Policy blocks. Runs in the page, as a string.
const WATCH_CSP = `window.__csp = [];
document.addEventListener("securitypolicyviolation", (e) => {
  window.__csp.push(e.violatedDirective + " " + e.blockedURI);
});`;
const blockedByCsp = (page: Page) => page.evaluate("window.__csp");

// Every page behind the sign-in, as an admin and (for the shared ones) as a member, at 360 px and
// on desktop. The component-level tests cannot tell whether a page is reachable or fits.
const ADMIN_PAGES = [
  "/",
  "/watchlist",
  "/history",
  "/stats",
  "/catalog",
  "/catalog?view=cards",
  "/catalog/swipe?view=dismissed",
  "/profile",
  "/groups",
  "/groups/new",
  "/movies/27205",
  "/members",
  "/admin",
  "/admin/settings",
  "/admin/providers",
  "/admin/features",
  "/admin/members",
  "/admin/invitations",
  "/admin/selections",
  "/admin/audit",
];
const MEMBER_PAGES = [
  "/",
  "/watchlist",
  "/history",
  "/stats",
  "/catalog?view=cards",
  "/catalog/swipe?view=dismissed",
  "/members",
  "/profile",
  "/groups",
];

// Runs inside the page, as a string, so the test tooling does not rewrite it. A button whose text
// is taller or wider than the button itself overflows it (analysis 1.3).
const CLIPPED_BUTTONS = `(() =>
  [...document.querySelectorAll('button, a[data-slot="button"], [role="button"]')]
    .filter((el) => el.getClientRects().length > 0)
    .filter((el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)
    .map((el) => (el.textContent ?? "").trim().slice(0, 40)))()`;

// The profile belongs to the person; every other page lives under the group.
const OUTSIDE_GROUP = new Set(["/profile", "/groups", "/groups/new"]);
const addressOf = (path: string) => (OUTSIDE_GROUP.has(path) ? path : inGroup(path));

const groups = [
  { user: "anna", pages: ADMIN_PAGES.map(addressOf) },
  { user: "marco", pages: MEMBER_PAGES.map(addressOf) },
];

for (const { user, pages } of groups) {
  test.describe(`signed in as ${user}`, () => {
    test.use({ storageState: authFile(user) });

    for (const path of pages) {
      test.describe(path, () => {
        test("opens, with no accessibility violations and nothing blocked by the CSP", async ({
          page,
        }) => {
          await page.addInitScript(WATCH_CSP);
          const response = await page.goto(path, { waitUntil: "networkidle" });
          expect(await blockedByCsp(page)).toEqual([]);
          expect(response?.status()).toBe(200);
          const { pathname, search } = new URL(page.url());
          expect(pathname + search, "not redirected").toBe(path);
          const results = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
            .analyze();
          expect(
            results.violations.map(
              (v) => `${v.id} (${v.impact}): ${v.nodes[0]?.html.slice(0, 100)}`,
            ),
          ).toEqual([]);
        });

        test("does not scroll sideways and no button text overflows its button", async ({
          page,
        }) => {
          await page.goto(path, { waitUntil: "networkidle" });
          const wider = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          );
          expect(wider).toBeLessThanOrEqual(0);
          expect(await page.evaluate(CLIPPED_BUTTONS)).toEqual([]);
        });
      });
    }
  });
}
