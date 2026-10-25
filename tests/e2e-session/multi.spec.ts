import { expect, test } from "@playwright/test";
import { authFile, GROUP_SLUG, groupFilms, inGroup, reseed, SECOND_GROUP_SLUG } from "./support";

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
    expect(hrefs.filter((href) => href?.includes(GROUP_SLUG))).toEqual([]);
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

  test("lead to the same page of the group `/` opens, or to the list when none is chosen", async ({
    page,
  }) => {
    // Marco is in two groups and has opened none yet: he has to choose.
    await page.goto("/watchlist?view=shared");
    expect(new URL(page.url()).pathname).toBe("/groups");

    await page.goto(inGroup());
    await page.goto("/watchlist?view=shared");
    expect(new URL(page.url()).pathname).toBe(`${inGroup()}/watchlist`);
    expect(new URL(page.url()).search).toBe("?view=shared");
    expect((await page.goto("/wp-login.php"))?.status()).toBe(404);
  });
});

test.describe("switching and creating groups", () => {
  test.describe("anna, in two groups", () => {
    test.use({ storageState: authFile("anna") });

    test("the bar names the group, opens the list and moves to the other one", async ({ page }) => {
      await page.goto(inGroup());
      await page.getByRole("button", { name: /Cambia gruppo/ }).click();
      const panel = page.getByRole("dialog", { name: "I tuoi gruppi" });
      await expect(panel.getByRole("link", { name: /Cineforum del martedì/ })).toBeVisible();
      await expect(panel.getByRole("link", { name: /Cinema del venerdì/ })).toHaveAttribute(
        "aria-current",
        "true",
      );
      await panel.getByRole("link", { name: /Cineforum del martedì/ }).click();
      await page.waitForURL((url) => url.pathname === SECOND);
      await expect(
        page.getByRole("button", { name: /Gruppo: Cineforum del martedì/ }),
      ).toBeVisible();
    });

    test("`/` leads back to the last group opened", async ({ page }) => {
      await page.goto(SECOND);
      await page.goto("/");
      expect(new URL(page.url()).pathname).toBe(SECOND);
      await page.goto(inGroup("/catalog"));
      await page.goto("/");
      expect(new URL(page.url()).pathname).toBe(inGroup());
    });

    test("the list of groups shows the role in each", async ({ page }) => {
      await page.goto("/groups");
      await expect(page.getByRole("heading", { level: 1, name: "I tuoi gruppi" })).toBeVisible();
      const items = page.getByRole("listitem").filter({ hasText: "Cineforum del martedì" });
      await expect(items).toContainText("Membro");
      await expect(
        page.getByRole("listitem").filter({ hasText: "Cinema del venerdì" }),
      ).toContainText("Amministratore");
    });
  });

  test.describe("people with one group", () => {
    test.use({ storageState: authFile("giulia") });

    test("see no switcher, and cannot create a group", async ({ page }) => {
      await page.goto(inGroup());
      await expect(page.getByRole("button", { name: /Cambia gruppo/ })).toHaveCount(0);
      await page.goto("/groups/new");
      await page.waitForURL((url) => url.pathname === "/groups");
    });
  });

  test.describe("marco, who administers one group", () => {
    test.use({ storageState: authFile("marco") });

    test("creates a group, lands on its services page and is its admin", async ({ page }) => {
      await page.goto("/groups/new");
      await page.getByLabel("Nome del gruppo").fill("Cineforum del martedì");
      await page.getByRole("button", { name: "Crea il gruppo" }).click();
      await page.waitForURL((url) => url.pathname.endsWith("/admin/providers"));
      // The same name as an existing group is fine; the address tells them apart.
      expect(new URL(page.url()).pathname).toMatch(/^\/g\/[a-z2-9]{8}\//);
      await expect(page.getByRole("navigation", { name: "Amministrazione" })).toBeVisible();

      await page.goto("/groups");
      const same = page.getByRole("listitem").filter({ hasText: "Cineforum del martedì" });
      await expect(same).toHaveCount(2);
      // Same name, but each says its role and size, and the link goes to its own address.
      const texts = await same.allTextContents();
      expect(texts[0]).not.toBe(texts[1]);
      const hrefs = await same
        .getByRole("link")
        .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
      expect(new Set(hrefs).size).toBe(2);
      // The switcher tells them apart too.
      await page.goto(SECOND);
      await page.getByRole("button", { name: /Cambia gruppo/ }).click();
      await expect(page.getByRole("dialog").locator("li a").first()).toBeVisible();
      const entries = await page.getByRole("dialog").locator("li a").allTextContents();
      const named = entries.filter((text) => text.includes("Cineforum del martedì"));
      expect(named).toHaveLength(2);
      expect(named[0]).not.toBe(named[1]);
    });

    test("a very long name wraps at 360 px instead of overflowing, in the bar and in the lists", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      const name = `Il circolo del cinema d'essai e delle proiezioni sperimentali ${"x".repeat(45)}`;
      await page.goto("/groups/new");
      await page.getByLabel("Nome del gruppo").fill(name);
      await page.getByRole("button", { name: "Crea il gruppo" }).click();
      await page.waitForURL((url) => url.pathname.endsWith("/admin/providers"));

      const sideways = () =>
        page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
      expect(await sideways()).toBeLessThanOrEqual(0);

      const trigger = page.getByRole("button", { name: /Cambia gruppo/ });
      const box = await trigger.boundingBox();
      expect(box?.width ?? 0).toBeLessThanOrEqual(360);
      await trigger.click();
      const panel = page.getByRole("dialog", { name: "I tuoi gruppi" });
      await expect(panel).toBeVisible();
      expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
      await page.keyboard.press("Escape");

      await page.goto("/groups");
      expect(await sideways()).toBeLessThanOrEqual(0);
    });

    test("a name that is empty is refused with a message", async ({ page }) => {
      await page.goto("/groups/new");
      await page.getByRole("button", { name: "Crea il gruppo" }).click();
      await expect(page.locator("#name-error")).toContainText("Inserisci il nome del gruppo");
      expect(new URL(page.url()).pathname).toBe("/groups/new");
    });
  });
});

test.describe("accounts and groups that cross (MG-10, MG-13)", () => {
  test.beforeAll(() => reseed("multi"));

  test.describe("anna, admin of the first group", () => {
    test.use({ storageState: authFile("anna") });

    test("can recover a member of her group only, not one who is in a group she does not run", async ({
      page,
    }) => {
      await page.goto(inGroup("/admin/members"));
      const origin = new URL(page.url()).origin;
      const response = await page.request.get(`/api/g/${GROUP_SLUG}/admin/members`);
      const { members } = await response.json();
      const idOf = (name: string) =>
        members.find((m: { displayName: string }) => m.displayName === name).membershipId;

      const asAdmin = { headers: { origin } };
      // Giulia is in this group only.
      const giulia = await page.request.post(
        `/api/g/${GROUP_SLUG}/admin/members/${idOf("Giulia")}/recovery`,
        asAdmin,
      );
      expect(giulia.status()).toBe(201);
      // Marco also runs the second group, where anna is a plain member.
      const marco = await page.request.post(
        `/api/g/${GROUP_SLUG}/admin/members/${idOf("Marco")}/recovery`,
        asAdmin,
      );
      expect(marco.status()).toBe(409);
      expect((await marco.json()).code).toBe("RECOVERY_NOT_ALLOWED");
    });

    test("leaves the second group from the list and ends up in the first", async ({ page }) => {
      await page.goto("/groups");
      const second = page.getByRole("listitem").filter({ hasText: "Cineforum del martedì" });
      await second.getByRole("button", { name: /Esci dal gruppo/ }).click();
      const dialog = page.getByRole("alertdialog");
      await expect(dialog).toContainText("Le tue proposte in questo gruppo vengono eliminate");
      await dialog.getByRole("button", { name: "Esci dal gruppo" }).click();

      await page.waitForURL((url) => url.pathname === inGroup());
      await page.goto("/groups");
      await expect(
        page.getByRole("listitem").filter({ hasText: "Cineforum del martedì" }),
      ).toHaveCount(0);
      expect((await page.goto(SECOND))?.status()).toBe(404);
    });
  });

  test.describe("marco, the only administrator of the second group", () => {
    test.use({ storageState: authFile("marco") });

    test("is told to name another administrator first", async ({ page }) => {
      await page.goto("/groups");
      const second = page.getByRole("listitem").filter({ hasText: "Cineforum del martedì" });
      await second.getByRole("button", { name: /Esci dal gruppo/ }).click();
      const dialog = page.getByRole("alertdialog");
      await dialog.getByRole("button", { name: "Esci dal gruppo" }).click();
      await expect(dialog).toContainText("Sei l'unico amministratore");
      expect((await page.goto(SECOND))?.status()).toBe(200);
    });
  });
});

test.describe("deleting a group (MG-15, MG-18)", () => {
  test.beforeAll(() => reseed("multi"));

  test.describe("marco, administrator of the second group", () => {
    test.use({ storageState: authFile("marco") });

    test("needs the name typed, then removes the group and moves on to the other one", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      await page.goto(`${SECOND}/admin/settings`);
      await page.getByRole("button", { name: "Cancella il gruppo" }).click();
      const dialog = page.getByRole("alertdialog");
      await expect(dialog).toContainText("Cancellare «Cineforum del martedì»?");
      await expect(dialog).toContainText("verranno cancellati per sempre");
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);

      const confirm = dialog.getByRole("button", { name: "Cancella il gruppo" });
      await expect(confirm).toBeDisabled();
      await dialog.getByLabel("Per confermare, scrivi il nome del gruppo").fill("Cineforum");
      await expect(confirm).toBeDisabled();
      await dialog
        .getByLabel("Per confermare, scrivi il nome del gruppo")
        .fill("Cineforum del martedì");
      await expect(confirm).toBeEnabled();
      await confirm.click();

      // The group is gone, and he lands in the one he still has.
      await page.waitForURL((url) => url.pathname === inGroup());
      await expect(page.getByText("Gruppo cancellato")).toBeVisible();
      expect((await page.goto(SECOND))?.status()).toBe(404);
      expect((await page.request.get(`/api${SECOND}/screenings/current`)).status()).toBe(404);
    });
  });

  test.describe("the other members of that group", () => {
    test.describe("anna", () => {
      test.use({ storageState: authFile("anna") });

      test("no longer see it, and `/` follows the memberships that are left", async ({ page }) => {
        expect((await page.goto(SECOND))?.status()).toBe(404);
        await page.goto("/groups");
        await expect(
          page.getByRole("listitem").filter({ hasText: "Cineforum del martedì" }),
        ).toHaveCount(0);
        await page.goto("/");
        expect(new URL(page.url()).pathname).toBe(inGroup());
      });
    });

    test.describe("ospite, who had no other group", () => {
      test.use({ storageState: authFile("ospite") });

      test("is asked for an invitation", async ({ page }) => {
        await page.goto("/");
        await page.waitForURL((url) => url.pathname === "/join");
        await expect(page.getByRole("heading", { name: "Serve un invito" })).toBeVisible();
      });
    });
  });
});

test.describe("the two groups stay apart (phase 6)", () => {
  test.describe.configure({ mode: "serial" });
  test.beforeAll(() => reseed("multi"));
  test.afterAll(() => reseed("full"));

  const api = (slug: string, path: string) => `/api/g/${slug}${path}`;
  const tmdbIds = (body: { candidates: { movie: { tmdbId: number } }[] }) =>
    body.candidates.map((item) => item.movie.tmdbId);
  let onlyInFirst = 0;
  let onlyInSecond = 0;
  let firstScreening = "";

  test.describe("anna proposes a different film in each group", () => {
    test.use({ storageState: authFile("anna") });

    test("each list holds its own proposals", async ({ page }) => {
      await page.goto(inGroup());
      const origin = new URL(page.url()).origin;
      const asApp = { headers: { origin } };
      const candidatesOf = async (slug: string) =>
        tmdbIds(await (await page.request.get(api(slug, "/candidates"))).json());

      const firstBefore = await candidatesOf(GROUP_SLUG);
      const secondBefore = await candidatesOf(SECOND_GROUP_SLUG);
      const taken = new Set([...firstBefore, ...secondBefore]);
      const free = groupFilms(80).filter((film) => !taken.has(film.id));
      // A film already watched in a group cannot be proposed there: take the first that can.
      const propose = async (slug: string, skip: ReadonlySet<number>) => {
        for (const film of free) {
          if (skip.has(film.id)) continue;
          const added = await page.request.post(api(slug, "/watchlist"), {
            ...asApp,
            data: { tmdbId: film.id },
          });
          if (added.status() === 201) return film.id;
        }
        throw new Error(`No film could be proposed in ${slug}`);
      };
      onlyInFirst = await propose(GROUP_SLUG, new Set());
      onlyInSecond = await propose(SECOND_GROUP_SLUG, new Set([onlyInFirst]));

      const first = await candidatesOf(GROUP_SLUG);
      const second = await candidatesOf(SECOND_GROUP_SLUG);
      expect(first).toContain(onlyInFirst);
      expect(first).not.toContain(onlyInSecond);
      expect(second).toContain(onlyInSecond);
      expect(second).not.toContain(onlyInFirst);

      const mine = async (slug: string) =>
        (
          (await (await page.request.get(api(slug, "/watchlist"))).json()).items as {
            movie: { tmdbId: number };
          }[]
        ).map((item) => item.movie.tmdbId);
      // Her own list in each group: the film proposed there, and not the one proposed in the other.
      const inFirst = await mine(GROUP_SLUG);
      const inSecond = await mine(SECOND_GROUP_SLUG);
      expect(inFirst).toContain(onlyInFirst);
      expect(inFirst).not.toContain(onlyInSecond);
      expect(inSecond).toContain(onlyInSecond);
      expect(inSecond).not.toContain(onlyInFirst);

      const current = await page.request.get(api(GROUP_SLUG, "/screenings/current"));
      firstScreening = (await current.json()).screening.id;
    });
  });

  test.describe("marco draws in the second group, where he is the admin", () => {
    test.use({ storageState: authFile("marco") });

    test("the film comes from that group's pool and the first group is not touched", async ({
      page,
    }) => {
      await page.goto(SECOND);
      const origin = new URL(page.url()).origin;
      const pool = tmdbIds(
        await (await page.request.get(api(SECOND_GROUP_SLUG, "/candidates"))).json(),
      );
      const drawn = await page.request.post(api(SECOND_GROUP_SLUG, "/admin/selections/draw"), {
        headers: { origin },
        data: {},
      });
      expect(drawn.status()).toBe(201);
      const { screening } = await drawn.json();
      expect(pool).toContain(screening.tmdbId);
      expect(screening.tmdbId).not.toBe(onlyInFirst);

      // The first group still has its own current screening, and nothing of the draw.
      const current = await (await page.request.get(api(GROUP_SLUG, "/screenings/current"))).json();
      expect(current.screening.id).toBe(firstScreening);
      expect(current.screening.id).not.toBe(screening.id);
    });

    test("a shared link opens the group it is about, whatever group was open last", async ({
      page,
    }) => {
      await page.goto(SECOND);
      await page.goto(inGroup());
      const whatsapp = page.getByRole("link", { name: "Invia su WhatsApp" });
      await expect(whatsapp).toBeVisible();
      await expect.poll(async () => (await whatsapp.getAttribute("href")) ?? "").toContain("wa.me");
      const message = decodeURIComponent((await whatsapp.getAttribute("href")) ?? "");
      const shared = message.split("\n").pop() ?? "";
      expect(new URL(shared).pathname).toBe(inGroup());

      // Whoever opens it later, with the other group as their last one, lands in this one.
      await page.goto(SECOND);
      await page.goto(new URL(shared).pathname);
      expect(new URL(page.url()).pathname).toBe(inGroup());
    });
  });
});
