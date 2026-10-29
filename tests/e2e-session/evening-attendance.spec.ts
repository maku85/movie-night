import { expect, test } from "@playwright/test";
import { authFile, GROUP_SLUG, groupFilms, inGroup, reseed } from "./support";

test.afterAll(() => reseed("full"));

test("members answer as soon as the date is announced, and the answer moves to the movie's evening", async ({
  browser,
}) => {
  // "theme": no screening yet, attendance on.
  reseed("theme");
  const admin = await (await browser.newContext({ storageState: authFile("anna") })).newPage();
  const member = await (await browser.newContext({ storageState: authFile("marco") })).newPage();
  const away = await (await browser.newContext({ storageState: authFile("giulia") })).newPage();
  const chiViene = member.getByRole("heading", { name: "Chi viene" });

  await member.goto(inGroup());
  await expect(chiViene).toHaveCount(0);

  await admin.goto(inGroup("/admin/selections"));
  await admin.waitForLoadState("networkidle");
  await admin.getByRole("button", { name: "Conferma la data" }).click();
  await expect(admin.getByRole("button", { name: "Cambia data" })).toBeVisible();

  await member.reload();
  await expect(chiViene).toBeVisible();
  await member.getByRole("button", { name: "Ci sono", exact: true }).click();
  // The button turns at once; the list changes once the answer is saved.
  await expect(member.getByText("Ci sono (1):")).toBeVisible();
  await member.reload();
  await expect(member.getByRole("button", { name: "Ci sono", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await away.goto(inGroup());
  await away.getByRole("button", { name: "Non ci sono" }).click();
  await expect(away.getByText("Non ci sono (1):")).toBeVisible();

  // "Chi c'è stasera" is offered only while the member draw is off.
  const off = await admin.request.patch(`/api/g/${GROUP_SLUG}/admin/features/MEMBER_DRAW`, {
    data: { enabled: false },
    headers: { origin: new URL(admin.url()).origin },
  });
  expect(off.ok()).toBe(true);
  await admin.reload();
  const box = (name: string) =>
    admin.getByRole("group", { name: "Chi c’è stasera" }).getByRole("checkbox", { name });
  await expect(box("Giulia")).not.toBeChecked();
  await expect(box("Marco")).toBeChecked();
  await expect(
    admin.getByText("Già tolti perché hanno risposto «Non ci sono»: Giulia."),
  ).toBeVisible();

  await admin.getByText("Cerca e scegli").click();
  await admin.getByLabel("Cerca un film").fill(groupFilms(1)[0].title);
  await admin.getByRole("button", { name: "Cerca" }).click();
  await admin.getByRole("button", { name: "Scegli", exact: true }).first().click();
  await admin.getByRole("button", { name: "Scegli questo film" }).click();
  await expect(admin.getByText(/^Data: /)).toBeVisible({ timeout: 20_000 });

  await member.reload();
  await expect(
    member.getByRole("complementary", { name: "Data della prossima serata" }),
  ).toHaveCount(0);
  await expect(member.getByRole("button", { name: "Ci sono", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
