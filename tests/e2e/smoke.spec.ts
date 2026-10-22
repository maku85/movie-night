import { expect, test } from "@playwright/test";

test("the home page shows the base layout with navigation", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Film della settimana" })).toBeVisible();

  const nav = page.getByRole("navigation", { name: "Navigazione principale" });
  for (const label of ["Home", "Catalogo", "Liste", "Storico", "Profilo"]) {
    await expect(nav.getByRole("link", { name: label })).toBeVisible();
  }
  await expect(nav.getByRole("link", { name: "Admin" })).toHaveCount(0);
});

test("navigation leads to the other sections", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Navigazione principale" })
    .getByRole("link", { name: "Catalogo" })
    .click();
  await expect(page).toHaveURL(/\/catalog$/);
  await expect(page.getByRole("heading", { name: "Catalogo", level: 1 })).toBeVisible();
});
