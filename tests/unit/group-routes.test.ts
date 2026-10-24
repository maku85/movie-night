// The group is in the URL and every entry point checks it (MG-3, MG-8). These tests read the
// source so that a page, route or action added later without a guard, or a link written by hand
// without the group, fails here instead of in production.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..", "src");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}
const files = walk(ROOT).map((path) => ({
  path: relative(ROOT, path),
  text: readFileSync(path, "utf8"),
}));
const named = (pattern: RegExp) => files.filter((file) => pattern.test(file.path));

const GROUP_SECTIONS = "catalog|watchlist|admin|history|stats|movies";
const GUARD = /requireGroup(Member|Admin)(Api)?\(slug\)/;

describe("entry points of a group", () => {
  const entries = [
    ...named(/^app\/\(app\)\/g\/\[slug\]\/(.*\/)?page\.tsx$/),
    ...named(/^app\/\(app\)\/g\/\[slug\]\/(.*\/)?actions\.ts$/),
    ...named(/^app\/api\/g\/\[slug\]\/.*route\.ts$/),
  ];

  it("finds them", () => {
    expect(entries.length).toBeGreaterThan(40);
  });

  it.each(entries.map((file) => [file.path, file.text]))("%s checks the group", (_path, text) => {
    expect(text).toMatch(GUARD);
    // No call may ask about another group: every guard call is given the slug of the URL.
    const calls = text.match(/requireGroup(Member|Admin)(Api)?\(/g) ?? [];
    const withSlug = text.match(/requireGroup(Member|Admin)(Api)?\(slug\)/g) ?? [];
    expect(withSlug.length).toBe(calls.length);
  });

  it("every exported server action takes the slug first", () => {
    for (const file of named(/^app\/\(app\)\/g\/\[slug\]\/(.*\/)?actions\.ts$/)) {
      const actions = [...file.text.matchAll(/export async function \w+\(\s*([^)]*)\)/g)];
      expect(actions.length, file.path).toBeGreaterThan(0);
      for (const [, firstArgument] of actions) {
        expect(firstArgument.trim().startsWith("slug: string"), file.path).toBe(true);
      }
    }
  });

  it("every route reads the slug from the URL, not from the body or the query", () => {
    for (const file of named(/^app\/api\/g\/\[slug\]\/.*route\.ts$/)) {
      expect(file.text, file.path).toContain("const { slug } = await ctx.params");
    }
  });
});

describe("no path written by hand", () => {
  const hand = files.filter((file) => file.path !== "lib/group-path.ts");

  it("has no <Link> to a page of the group (use GroupLink)", () => {
    const pattern = new RegExp(`<Link\\b[^>]*href=\\{?["'\`]/(${GROUP_SECTIONS})`);
    expect(hand.filter((file) => pattern.test(file.text)).map((file) => file.path)).toEqual([]);
  });

  it("has no redirect to a page of the group (use groupPath)", () => {
    const pattern = new RegExp(`redirect\\(\\s*["'\`]/(${GROUP_SECTIONS})`);
    expect(hand.filter((file) => pattern.test(file.text)).map((file) => file.path)).toEqual([]);
  });

  it("has no address of the group's API (use groupApiPath or useGroup().api)", () => {
    const pattern = /["'`]\/api\/(admin|candidates|members|movies|providers|screenings|watchlist)/;
    expect(hand.filter((file) => pattern.test(file.text)).map((file) => file.path)).toEqual([]);
  });
});
