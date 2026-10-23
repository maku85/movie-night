import { expect, test } from "@playwright/test";

// The signed-in pages cannot be reached here (no session in the test server), so this covers the
// sign-in page: what loads with motion switched off must be visible and usable at once.
test.use({ reducedMotion: "reduce" });

test("with reduced motion the page is fully shown and usable straight away", async ({ page }) => {
  await page.goto("/login");
  const opacity = await page.locator("main").evaluate((el) => Number(getComputedStyle(el).opacity));
  expect(opacity).toBe(1);

  const email = page.getByLabel("Email");
  await email.fill("a@example.com");
  await expect(email).toHaveValue("a@example.com");

  const running = await page.evaluate(
    () => document.getAnimations().filter((a) => a.playState === "running").length,
  );
  expect(running, "no animation is still running").toBe(0);
});
