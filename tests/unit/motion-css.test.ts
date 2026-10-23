import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/app/globals.css", "utf8");

/** The body of a block that starts at `open`, braces balanced. */
function blockAt(source: string, open: number): string {
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === "{") depth++;
    if (source[i] === "}" && --depth === 0) return source.slice(open + 1, i);
  }
  throw new Error("Unbalanced braces");
}

function keyframes(): { name: string; properties: string[] }[] {
  return [...css.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)].map((match) => {
    const body = blockAt(css, (match.index ?? 0) + match[0].length - 1);
    const declarations = [...body.matchAll(/([a-z-]+)\s*:[^;{}]+;/g)].map((m) => m[1]);
    return { name: match[1], properties: [...new Set(declarations)] };
  });
}

describe("motion in globals.css (G3)", () => {
  it("animates only opacity and transform", () => {
    const frames = keyframes();
    expect(frames.length).toBeGreaterThan(0);
    const offenders = frames.flatMap(({ name, properties }) =>
      properties.filter((p) => !["opacity", "transform"].includes(p)).map((p) => `${name}: ${p}`),
    );
    expect(offenders).toEqual([]);
  });

  it("does not hold the page-in transform once it ends", () => {
    const utility = css.match(/@utility animate-page-in\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(utility).toMatch(/animation:\s*page-in\b/);
    expect(utility).not.toMatch(/\b(?:both|forwards)\b/);
  });

  it("never transitions layout properties", () => {
    expect(css).not.toMatch(
      /transition(?:-property)?\s*:[^;]*\b(?:width|height|top|left|margin|padding)\b/,
    );
  });

  it("switches off animation and view transitions for people who ask for less motion", () => {
    const reduced = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\)\s*\{/g)].map((m) =>
      blockAt(css, (m.index ?? 0) + m[0].length - 1),
    );
    expect(reduced.some((b) => b.includes("animation-duration"))).toBe(true);
    expect(reduced.some((b) => b.includes("::view-transition-group(*)"))).toBe(true);
  });
});
