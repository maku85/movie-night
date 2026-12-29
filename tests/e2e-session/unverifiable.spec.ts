import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { expect, test } from "@playwright/test";
import { authFile, inGroup, reseed } from "./support";

// When TMDB cannot say where a film streams, the film is "unverifiable": the list says so and the
// draw never treats it as available (AGENTS.md, TMDB rule). The scenario is seeded two days back,
// so every availability check has expired and the app has to ask the fake TMDB again, which fails.

test.skip(({ isMobile }) => isMobile, "one run is enough");

const tmdbBase = parseEnv(readFileSync(".env.localdev", "utf8")).TMDB_API_BASE_URL;
const controlTmdb = (body: object) =>
  fetch(`${tmdbBase}/__control`, { method: "POST", body: JSON.stringify(body) });

test.beforeAll(async () => {
  reseed("full", new Date(Date.now() - 2 * 24 * 60 * 60 * 1000));
  await controlTmdb({ reset: true, fail: "watch-providers", status: 503 });
});

test.afterAll(async () => {
  await controlTmdb({ reset: true });
  reseed("full");
});

test("a film TMDB cannot check is shown as unverifiable and never drawn", async ({
  browser,
}, testInfo) => {
  const use = testInfo.project.use;
  const marco = await browser.newContext({ ...use, storageState: authFile("marco") });
  const anna = await browser.newContext({ ...use, storageState: authFile("anna") });

  await test.step("the list marks the proposals as unverifiable", async () => {
    const page = await marco.newPage();
    await page.goto(inGroup("/watchlist"));
    await expect(page.getByText("Disponibilità non verificabile").first()).toBeVisible();
  });

  await test.step("with the open evening cancelled, the draw says TMDB is down and draws nothing", async () => {
    const page = await anna.newPage();
    await page.goto(inGroup("/admin/selections"));
    // The postpone form has the same field; the one to cancel comes last.
    await page.getByLabel("Motivo (facoltativo)").last().fill("Prova");
    await page.getByRole("button", { name: "Annulla selezione" }).click();
    await page.getByRole("button", { name: "Annulla selezione" }).last().click();
    await expect(page.getByText("Nessuna proiezione attiva")).toBeVisible();

    // Not one proposal could be checked: the draw refuses (CATALOG_UNAVAILABLE) instead of
    // treating them as available, or as unavailable.
    await page.getByRole("button", { name: /Conferma la data|Continua senza data/ }).click();
    await page.getByRole("button", { name: "Estrai un film" }).click();
    await expect(
      page.getByText("Il catalogo dei film non è raggiungibile al momento. Riprova tra poco."),
    ).toBeVisible({ timeout: 20_000 });
    await page.reload();
    await expect(page.getByText("Nessuna proiezione attiva")).toBeVisible();
  });

  await marco.close();
  await anna.close();
});
