import { inflateSync } from "node:zlib";
import { expect, test } from "@playwright/test";

type Icon = { src: string; sizes: string; type: string; purpose?: string };
type Manifest = { id: string; lang: string; display: string; icons: Icon[] };

/** Size and first pixel of a PNG (RGBA, 8 bits, as the icon route produces). */
function readPng(bytes: Buffer) {
  let width = 0;
  let height = 0;
  let colorType = 0;
  const data: Buffer[] = [];
  for (let position = 8; position < bytes.length; ) {
    const length = bytes.readUInt32BE(position);
    const type = bytes.toString("ascii", position + 4, position + 8);
    const body = bytes.subarray(position + 8, position + 8 + length);
    if (type === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      colorType = body[9];
    }
    if (type === "IDAT") data.push(body);
    position += 12 + length;
  }
  // The first pixel of the first row is stored as is, whatever the row's filter.
  const raw = inflateSync(Buffer.concat(data));
  return { width, height, colorType, corner: { r: raw[1], g: raw[2], b: raw[3], a: raw[4] } };
}

async function manifestOf(request: import("@playwright/test").APIRequestContext) {
  const response = await request.get("/manifest.webmanifest");
  expect(response.status()).toBe(200);
  return (await response.json()) as Manifest;
}

test("the manifest describes an installable app, with regular and maskable icons", async ({
  request,
}) => {
  const manifest = await manifestOf(request);
  expect(manifest).toMatchObject({ id: "/", lang: "it", display: "standalone" });
  const purposes = (size: string) =>
    manifest.icons.filter((i) => i.sizes === size).map((i) => i.purpose);
  expect(purposes("192x192")).toContain("any");
  expect(purposes("512x512")).toEqual(expect.arrayContaining(["any", "maskable"]));
});

test("every icon in the manifest is served without signing in, at the size it declares", async ({
  request,
}) => {
  for (const icon of (await manifestOf(request)).icons) {
    const response = await request.get(icon.src);
    expect(response.status(), icon.src).toBe(200);
    expect(response.headers()["content-type"], icon.src).toBe("image/png");
    const png = readPng(await response.body());
    expect(png.colorType, icon.src).toBe(6);
    expect(`${png.width}x${png.height}`, icon.src).toBe(icon.sizes);
  }
});

test("maskable and Apple icons fill the whole square, regular ones keep rounded corners", async ({
  request,
}) => {
  const manifest = await manifestOf(request);
  const maskable = manifest.icons.find((i) => i.purpose === "maskable");
  expect(maskable).toBeDefined();
  for (const src of [maskable?.src ?? "", "/icons/apple"]) {
    const png = readPng(await (await request.get(src)).body());
    expect(
      png.corner.a,
      `${src} must be opaque in the corner, or Android and iOS add a white edge`,
    ).toBe(255);
  }
  for (const src of ["/icons/192", "/icons/512"]) {
    const png = readPng(await (await request.get(src)).body());
    expect(png.corner.a, `${src} keeps its rounded corner`).toBe(0);
  }
  expect((await request.get("/icons/apple")).status()).toBe(200);
  expect(readPng(await (await request.get("/icons/apple")).body())).toMatchObject({
    width: 180,
    height: 180,
  });
  expect((await request.get("/icons/unknown")).status()).toBe(404);
});

test("pages point to the manifest and to the Apple icon", async ({ page }) => {
  await page.goto("/login");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    "href",
    "/manifest.webmanifest",
  );
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    "href",
    /\/icons\/apple/,
  );
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#12141c");
});

test("the service worker file is served fresh, so a new version is picked up", async ({
  request,
}) => {
  const response = await request.get("/sw.js");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("javascript");
  const cacheControl = response.headers()["cache-control"] ?? "";
  expect(cacheControl).not.toContain("immutable");
  expect(cacheControl).toMatch(/max-age=0|no-cache|no-store/);
});

test("Chromium finds the app installable", async ({ page, context }) => {
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.waitForFunction(() => navigator.serviceWorker.getRegistration().then((r) => !!r));
  const client = await context.newCDPSession(page);
  await client.send("Page.enable");
  const { installabilityErrors } = (await client.send("Page.getInstallabilityErrors")) as {
    installabilityErrors: { errorId: string }[];
  };
  expect(installabilityErrors.map((e) => e.errorId)).toEqual([]);
});
