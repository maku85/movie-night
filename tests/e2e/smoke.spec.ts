import { expect, test } from "@playwright/test";

// The server runs with placeholder credentials, so these tests cover what needs no session.

test.describe("signed out", () => {
  for (const path of [
    "/",
    "/g/demo",
    "/catalog",
    "/admin/members",
    "/g/demo/catalog",
    "/g/demo/catalog?q=dune&genre=878&year=2021",
    "/g/demo/movies/157336",
    "/g/demo/watchlist",
    "/g/demo/watchlist?view=shared",
    "/g/demo/history",
    "/profile",
    "/g/demo/admin",
    "/setup",
    "/join",
  ]) {
    test(`${path} sends you to the sign-in page`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login(\?.*)?$/);
    });
  }

  test("the sign-in page has a heading, labelled fields and a link to register", async ({
    page,
  }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { level: 1, name: "Accedi" })).toBeVisible();
    await expect(page.getByLabel("Nome utente")).toBeVisible();
    await expect(page.getByLabel("Password")).toBeVisible();
    await page.getByRole("link", { name: "Registrati" }).click();
    await expect(page).toHaveURL(/\/register$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Crea il tuo account" }),
    ).toBeVisible();
  });

  test("the sign-in form validates before sending anything", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Accedi" }).click();
    await expect(page.getByText("Inserisci il nome utente.")).toBeVisible();
    await expect(page.getByText("Inserisci la password.")).toBeVisible();
  });

  test("the registration form checks the username", async ({ page }) => {
    await page.goto("/register");
    await page.getByLabel("Nome utente").fill("a b");
    await page.getByLabel("Nome visibile").fill("Anna");
    await page.getByLabel("Password").fill("password-lunga");
    await page.getByRole("button", { name: "Crea account" }).click();
    await expect(page.getByText(/Il nome utente deve avere da 3 a 20 caratteri/)).toBeVisible();
  });

  test("the registration form checks the password length", async ({ page }) => {
    await page.goto("/register");
    await page.getByLabel("Nome utente").fill("anna");
    await page.getByLabel("Nome visibile").fill("Anna");
    await page.getByLabel("Password").fill("short");
    await page.getByRole("button", { name: "Crea account" }).click();
    await expect(page.getByText("La password deve avere almeno 8 caratteri.")).toBeVisible();
  });
});

test.describe("API without a session", () => {
  test("answers 401 as JSON, not with a redirect", async ({ request }) => {
    for (const path of [
      "/api/me",
      "/api/g/demo/admin/members",
      "/api/g/demo/admin/invitations",
      "/api/g/demo/movies/search?q=dune",
      "/api/g/demo/movies/157336",
      "/api/g/demo/providers",
      "/api/g/demo/watchlist",
      "/api/g/demo/admin/selections",
      "/api/g/demo/screenings/current",
      "/api/g/demo/screenings/history",
      "/api/g/demo/screenings/history?page=2&pageSize=10",
      "/api/g/demo/candidates",
      "/api/g/demo/members/3f2b8c1e-5a47-4d0e-9b1f-6a7c2d8e9f10/watchlist",
      "/api/g/demo/admin/features",
      "/api/g/demo/screenings/3f2b8c1e-5a47-4d0e-9b1f-6a7c2d8e9f10/attendance",
      "/api/g/demo/screenings/3f2b8c1e-5a47-4d0e-9b1f-6a7c2d8e9f10/rating",
    ]) {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status(), path).toBe(401);
      expect(await response.json()).toMatchObject({ code: "UNAUTHENTICATED" });
    }
  });

  test("only administrators can change the streaming services, and never from another origin", async ({
    request,
  }) => {
    const crossOrigin = await request.put("/api/g/demo/admin/providers", {
      data: { providerIds: [8] },
      headers: { origin: "https://evil.example" },
    });
    expect(crossOrigin.status()).toBe(403);
    expect(await crossOrigin.json()).toMatchObject({ code: "FORBIDDEN" });

    const signedOut = await request.put("/api/g/demo/admin/providers", {
      data: { providerIds: [8] },
      headers: { origin: "http://localhost:3100" },
    });
    expect(signedOut.status()).toBe(401);
  });

  test("the Sentry tunnel refuses another origin, so no other site can spend the quota", async ({
    request,
  }) => {
    const foreign = await request.post("/api/monitoring", {
      data: "{}",
      headers: { origin: "https://evil.example" },
    });
    expect(foreign.status()).toBe(403);
  });

  test("nobody can add or remove proposals from another origin", async ({ request }) => {
    const foreign = { origin: "https://evil.example" };
    const add = await request.post("/api/g/demo/watchlist", {
      data: { tmdbId: 157336 },
      headers: foreign,
    });
    expect(add.status()).toBe(403);
    const remove = await request.delete(
      "/api/g/demo/watchlist/3f2b8c1e-5a47-4d0e-9b1f-6a7c2d8e9f10",
      {
        headers: foreign,
      },
    );
    expect(remove.status()).toBe(403);
  });

  test("attendance, votes, features and the evening's date cannot be changed from another origin or signed out", async ({
    request,
  }) => {
    const id = "3f2b8c1e-5a47-4d0e-9b1f-6a7c2d8e9f10";
    const calls = [
      ["put", `/api/g/demo/screenings/${id}/attendance`, { status: "YES" }],
      ["put", `/api/g/demo/screenings/${id}/rating`, { score: 4 }],
      ["patch", "/api/g/demo/admin/features/ATTENDANCE", { enabled: true }],
      ["put", "/api/g/demo/admin/screening-date", { scheduledFor: "2026-03-05T20:00:00Z" }],
      ["delete", "/api/g/demo/admin/screening-date", {}],
    ] as const;
    for (const [method, path, data] of calls) {
      const foreign = await request[method](path, {
        data,
        headers: { origin: "https://evil.example" },
      });
      expect(foreign.status(), path).toBe(403);
      const signedOut = await request[method](path, {
        data,
        headers: { origin: "http://localhost:3100" },
      });
      expect(signedOut.status(), path).toBe(401);
    }
  });

  test("nobody can start a selection from another origin or without a session", async ({
    request,
  }) => {
    for (const path of [
      "/api/g/demo/admin/selections/draw",
      "/api/g/demo/admin/selections/choose",
    ]) {
      const foreign = await request.post(path, {
        data: { tmdbId: 157336 },
        headers: { origin: "https://evil.example" },
      });
      expect(foreign.status(), path).toBe(403);
      const signedOut = await request.post(path, {
        data: { tmdbId: 157336 },
        headers: { origin: "http://localhost:3100" },
      });
      expect(signedOut.status(), path).toBe(401);
    }
  });

  test("nobody can postpone, close or cancel a screening from another origin or signed out", async ({
    request,
  }) => {
    const id = "3f2b8c1e-5a47-4d0e-9b1f-6a7c2d8e9f10";
    const bodies = {
      postpone: { scheduledFor: "2026-03-12T20:00:00Z" },
      watched: {},
      cancel: { confirm: true, reason: "x" },
    };
    for (const [action, data] of Object.entries(bodies)) {
      const path = `/api/g/demo/admin/screenings/${id}/${action}`;
      const foreign = await request.post(path, {
        data,
        headers: { origin: "https://evil.example" },
      });
      expect(foreign.status(), path).toBe(403);
      const signedOut = await request.post(path, {
        data,
        headers: { origin: "http://localhost:3100" },
      });
      expect(signedOut.status(), path).toBe(401);
    }
  });

  test("proposals need a session", async ({ request }) => {
    const headers = { origin: "http://localhost:3100" };
    const add = await request.post("/api/g/demo/watchlist", { data: { tmdbId: 157336 }, headers });
    expect(add.status()).toBe(401);
    const remove = await request.delete(
      "/api/g/demo/watchlist/3f2b8c1e-5a47-4d0e-9b1f-6a7c2d8e9f10",
      {
        headers,
      },
    );
    expect(remove.status()).toBe(401);
  });

  test("rejects state changes from another origin before anything else", async ({ request }) => {
    const response = await request.post("/api/invitations/accept", {
      data: { token: "x".repeat(43) },
      headers: { origin: "https://evil.example" },
    });
    expect(response.status()).toBe(403);
    expect(await response.json()).toMatchObject({ code: "FORBIDDEN" });
  });
});

test("invitation pages are not cached and do not leak the token in referrers", async ({
  request,
}) => {
  const response = await request.get(`/invite/${"y".repeat(43)}`);
  expect(response.headers()["referrer-policy"]).toBe("no-referrer");
  expect(response.headers()["cache-control"]).toContain("no-store");
});

test.describe("security headers", () => {
  for (const path of ["/login", "/invite/some-token", "/api/health-check-that-does-not-exist"]) {
    test(`${path} cannot be framed or sniffed, and does not announce the framework`, async ({
      request,
    }) => {
      const headers = (await request.get(path, { maxRedirects: 0 })).headers();
      expect(headers["x-frame-options"]).toBe("DENY");
      expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
      expect(headers["x-content-type-options"]).toBe("nosniff");
      expect(headers["x-powered-by"]).toBeUndefined();
    });
  }

  test("an invitation link still sends no referrer and is not cached", async ({ request }) => {
    const headers = (await request.get("/invite/some-token", { maxRedirects: 0 })).headers();
    expect(headers["referrer-policy"]).toBe("no-referrer");
    expect(headers["cache-control"]).toContain("no-store");
  });
});
