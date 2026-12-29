import { type Browser, expect, type Page, test } from "@playwright/test";
import { authFile, groupFilms, inGroup, reseed } from "./support";

// The whole life of an evening (SPEC 16.4), through the pages: invitation, proposals, direct
// choice, postponing, watched, history, vote, and the film leaving the pool. It changes the data,
// so it runs last and puts the "full" scenario back.

test.skip(({ isMobile }) => isMobile, "one run is enough");

test.beforeAll(() => reseed("group"));
test.afterAll(() => reseed("full"));

const [FIRST, SECOND, THIRD] = groupFilms(3);
const text = async (page: Page) =>
  ((await page.locator("main").textContent()) ?? "").replace(/\s+/g, " ");

/** The text of a page, loaded again each time it is asked for, once its skeleton is gone. */
async function reloaded(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator("main [aria-busy=true]")).toHaveCount(0);
  return text(page);
}

async function openAs(browser: Browser, user: string, use: object) {
  const context = await browser.newContext({ ...use, storageState: authFile(user) });
  return { context, page: await context.newPage() };
}

async function propose(page: Page, film: { id: number; title: string }) {
  await page.goto(inGroup(`/movies/${film.id}`));
  await page.getByRole("button", { name: "Aggiungi alla mia lista" }).click();
  await expect(page.getByRole("button", { name: "Rimuovi dalla mia lista" })).toBeVisible();
}

test("invitation, proposals, selection, postponing, watched, vote, exclusion", async ({
  browser,
}, testInfo) => {
  const use = testInfo.project.use;
  const anna = await openAs(browser, "anna", use);
  const marco = await openAs(browser, "marco", use);
  const giulia = await openAs(browser, "giulia", use);
  const ospite = await openAs(browser, "ospite", use);

  await test.step("the admin turns on attendance and votes", async () => {
    await anna.page.goto(inGroup("/admin/features"));
    for (const feature of ["Presenze", "Valutazioni"]) {
      await anna.page.getByRole("switch", { name: feature }).click();
      await expect(anna.page.getByText("Funzione salvata")).toBeVisible();
      await anna.page.reload();
      await expect(anna.page.getByRole("switch", { name: feature })).toBeChecked();
    }
  });

  await test.step("the admin invites, the guest joins", async () => {
    await anna.page.goto(inGroup("/admin/invitations"));
    await anna.page.getByRole("button", { name: "Crea invito" }).click();
    const link = await anna.page.getByLabel("Link").inputValue();
    expect(link).toContain("/invite/");
    await anna.page.getByRole("button", { name: "Chiudi" }).click();

    await ospite.page.goto(new URL(link).pathname);
    await ospite.page.getByRole("button", { name: "Unisciti al gruppo" }).click();
    await ospite.page.waitForURL((url) => url.pathname === inGroup());
    await expect(ospite.page.getByRole("heading", { level: 1 })).toBeVisible();
    await anna.page.goto(inGroup("/admin/members"));
    await expect(anna.page.getByText("Ospite")).toBeVisible();
  });

  await test.step("members search and propose films, the shared list counts them", async () => {
    await marco.page.goto(inGroup("/catalog"));
    await marco.page
      .getByRole("searchbox")
      .or(marco.page.getByPlaceholder(/cerca|titolo/i))
      .first()
      .fill(FIRST.title);
    await marco.page.getByRole("button", { name: "Cerca" }).click();
    await expect(marco.page.getByText(FIRST.title).first()).toBeVisible();

    await propose(marco.page, FIRST);
    await propose(marco.page, SECOND);
    await propose(giulia.page, SECOND);
    await propose(giulia.page, THIRD);

    // Two films each, three different ones in all (the second is on both lists). The button flips
    // before the server has answered, so the page is reloaded until the counts show up.
    for (const { page } of [marco, giulia]) {
      await expect
        .poll(() => reloaded(page, inGroup("/watchlist")))
        .toMatch(/La mia lista\s*·\s*2.*Condivisa\s*·\s*3/);
    }
  });

  await test.step("the admin chooses a film and everyone sees the same one", async () => {
    await anna.page.goto(inGroup("/admin/selections"));
    await anna.page.getByRole("button", { name: /Conferma la data|Continua senza data/ }).click();
    await anna.page.getByText("Cerca e scegli").click();
    await anna.page.getByLabel("Cerca un film").fill(SECOND.title);
    await anna.page.getByRole("button", { name: "Cerca" }).click();
    await anna.page.getByRole("button", { name: "Scegli", exact: true }).first().click();
    await anna.page.getByRole("button", { name: "Scegli questo film" }).click();
    await expect(anna.page.getByRole("heading", { name: SECOND.title })).toBeVisible();

    for (const { page } of [marco, giulia, ospite]) {
      await page.goto(inGroup());
      await expect(page.getByRole("heading", { name: SECOND.title })).toBeVisible();
    }
  });

  await test.step("postponing keeps the film and draws nothing new", async () => {
    const later = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    const value = `${later.toISOString().slice(0, 10)}T21:00`;
    await anna.page.goto(inGroup("/admin/selections"));
    await anna.page.getByLabel("Nuova data e ora").fill(value);
    await anna.page.getByRole("button", { name: "Salva nuova data" }).click();
    await anna.page.getByRole("button", { name: "Salva nuova data" }).last().click();
    await expect(anna.page.getByText("Posticipata", { exact: true })).toBeVisible();

    await marco.page.goto(inGroup());
    await expect(marco.page.getByRole("heading", { name: SECOND.title })).toBeVisible();
    await expect(marco.page.getByText("Posticipata", { exact: true })).toBeVisible();
  });

  await test.step("marking it watched puts it in the history", async () => {
    await anna.page.goto(inGroup("/admin/selections"));
    await anna.page.getByRole("button", { name: "Segna come visto" }).click();
    await anna.page.getByRole("button", { name: "Segna come visto" }).last().click();
    await expect(anna.page.getByText("Nessuna proiezione attiva")).toBeVisible();

    await giulia.page.goto(inGroup("/history"));
    await expect(giulia.page.getByText(SECOND.title).first()).toBeVisible();
  });

  await test.step("someone who was there votes", async () => {
    await marco.page.goto(inGroup("/history"));
    await marco.page.getByRole("button", { name: "C’ero" }).first().click();
    await marco.page.getByRole("radio", { name: "4 su 5" }).first().check({ force: true });
    await marco.page.getByRole("button", { name: "Salva il voto" }).first().click();
    await expect(marco.page.getByText("Voto salvato")).toBeVisible();
  });

  await test.step("the watched film is out of the pool and of the next draw", async () => {
    const lists = () => reloaded(marco.page, inGroup("/watchlist"));
    await expect.poll(lists).toMatch(/Condivisa\s*·\s*2/);
    await expect.poll(lists).not.toContain(SECOND.title);

    await anna.page.goto(inGroup("/admin/selections"));
    await anna.page.getByRole("button", { name: /Conferma la data|Continua senza data/ }).click();
    await anna.page.getByRole("button", { name: "Estrai un film" }).click();
    await expect(anna.page.getByText("Nessuna proiezione attiva")).toBeHidden({ timeout: 20_000 });
    // The page streams in: reload until the drawn film is on it.
    const drawn = () => reloaded(anna.page, inGroup("/admin/selections"));
    await expect.poll(drawn).toMatch(new RegExp(`${FIRST.title}|${THIRD.title}`));
    expect(await drawn()).not.toContain(SECOND.title);
  });

  for (const { context } of [anna, marco, giulia, ospite]) {
    await context.close();
  }
});
