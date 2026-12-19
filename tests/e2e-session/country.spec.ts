import { expect, type Page, test } from "@playwright/test";
import { authFile, inGroup, reseed } from "./support";

// Changing the group's country and time zone (settings page): the new values stick, and the
// services the new country lacks leave the group. The fake TMDB filters its catalog by country:
// of the group's four services, Spain has all but Paramount Plus (531).
test.skip(({ isMobile }) => isMobile, "one run is enough");
test.use({ storageState: authFile("anna") });

test.afterAll(() => reseed("full"));

// The label wraps the select, so the field's name ends with the chosen option: "Paese Italia".
const field = (page: Page, label: string) =>
  page.getByRole("combobox", { name: new RegExp(`^${label}`) });

test("a new country keeps the services it has and drops the others", async ({ page }) => {
  await page.goto(inGroup("/admin/settings"));
  await field(page, "Paese").selectOption("ES");
  await field(page, "Fuso orario").selectOption("Europe/Madrid");
  await page.getByRole("button", { name: "Salva paese e fuso" }).click();
  await page.getByRole("button", { name: "Salva paese e fuso" }).last().click();
  await expect(page.getByText("Paese e fuso salvati")).toBeVisible();

  await page.reload();
  await expect(field(page, "Paese")).toHaveValue("ES");
  await expect(field(page, "Fuso orario")).toHaveValue("Europe/Madrid");
  await expect(page.getByText("Ora abituale (Europe/Madrid)")).toBeVisible();

  await page.goto(inGroup("/admin/providers"));
  await expect(page.getByText("Catalogo TMDB per ES")).toBeVisible();
  const services = page.getByRole("group", { name: "Servizi streaming" });
  await expect(services.locator('input[value="8"]')).toBeChecked();

  // The services page lists only the new country's catalog, so it cannot show a service the group
  // kept by mistake: the audit entry is what proves Paramount Plus was removed.
  await page.goto(inGroup("/admin/audit"));
  const entry = page.getByRole("listitem").filter({ hasText: "Impostazioni modificate" }).first();
  await expect(entry).toContainText("Italia → Spagna");
  await expect(entry).toContainText("Europe/Rome → Europe/Madrid");
  await expect(entry).toContainText("Paramount Plus");
});
