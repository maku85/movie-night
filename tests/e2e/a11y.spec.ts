import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

// Pages that need no session. The signed-in pages are covered at component level in
// tests/unit/a11y-components.test.tsx, because the end-to-end server has no way to sign in.
const PAGES = ["/login", "/register", `/invite/${"y".repeat(43)}`];

// Collects what the Content-Security-Policy blocks. Runs in the page, as a string.
const WATCH_CSP = `window.__csp = [];
document.addEventListener("securitypolicyviolation", (e) => {
  window.__csp.push(e.violatedDirective + " " + e.blockedURI);
});`;
const blockedByCsp = (page: Page) => page.evaluate("window.__csp");

// Every check below that looks at colours or widths is meaningless on a page without CSS, so this
// fails first if the build under test does not apply Tailwind.
test("the page under test is styled", async ({ page }) => {
  await page.goto("/login", { waitUntil: "networkidle" });
  const styles = (await page.evaluate(`(() => {
    const field = document.querySelector("input#username");
    return {
      body: getComputedStyle(document.body).backgroundColor,
      fieldBorder: field ? getComputedStyle(field).borderTopWidth : null,
    };
  })()`)) as { body: string; fieldBorder: string | null };
  expect(styles.body, "the page has a background").not.toBe("rgba(0, 0, 0, 0)");
  expect(styles.fieldBorder, "the field has a border").not.toBe("0px");
});

for (const path of PAGES) {
  test.describe(path.replace(/\/invite\/.+/, "/invite/…"), () => {
    test("has no accessibility violations and nothing blocked by the CSP", async ({ page }) => {
      await page.addInitScript(WATCH_CSP);
      await page.goto(path, { waitUntil: "networkidle" });
      expect(await blockedByCsp(page)).toEqual([]);
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
        .analyze();
      expect(
        results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes[0]?.html.slice(0, 100)}`),
      ).toEqual([]);
    });

    test("does not scroll sideways", async ({ page }) => {
      await page.goto(path, { waitUntil: "networkidle" });
      const wider = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(wider).toBeLessThanOrEqual(0);
    });
  });
}

// Runs inside the page, as a string, so the test tooling does not rewrite it.
const BORDER_CONTRAST = `(selector) => {
  const canvas = document.createElement("canvas").getContext("2d");
  const rgba = (css) => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = "#000"; canvas.fillStyle = css; canvas.fillRect(0, 0, 1, 1); const d = canvas.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const el = document.querySelector(selector);
  if (!el) return null;
  const border = rgba(getComputedStyle(el).borderTopColor);
  let bg = [0, 0, 0, 1];
  for (let n = el.parentElement; n; n = n.parentElement) { const c = rgba(getComputedStyle(n).backgroundColor); if (c[3] > 0.99) { bg = c; break; } }
  const mixed = [0, 1, 2].map((i) => border[i] * border[3] + bg[i] * (1 - border[3]));
  const lum = (c) => { const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const [hi, lo] = [lum(mixed), lum(bg)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}`;

test("the edge of a text field stands out at least 3:1 from what is around it (WCAG 1.4.11)", async ({
  page,
}) => {
  await page.goto("/login", { waitUntil: "networkidle" });
  for (const selector of ["input#username", "input#password"]) {
    const ratio = (await page.evaluate(
      `(${BORDER_CONTRAST})(${JSON.stringify(selector)})`,
    )) as number;
    expect(ratio, selector).toBeGreaterThanOrEqual(3);
  }
});

test("buttons are at least 44 px tall, except small ones whose touch area is extended", async ({
  page,
}) => {
  for (const path of PAGES) {
    await page.goto(path, { waitUntil: "networkidle" });
    const heights = (await page.evaluate(`(() =>
      [...document.querySelectorAll('button[data-slot="button"]')]
        .filter((el) => el.dataset.size !== "sm" && el.dataset.size !== "icon-sm" && el.getClientRects().length > 0)
        .map((el) => [el.textContent, el.getBoundingClientRect().height])
    )()`)) as [string, number][];
    for (const [label, height] of heights) {
      expect(height, `${path}: "${label}"`).toBeGreaterThanOrEqual(44);
    }
  }
});
