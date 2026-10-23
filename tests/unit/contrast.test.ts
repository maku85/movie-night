import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Reads the real tokens from globals.css so a palette change that breaks contrast fails here.
const css = readFileSync("src/app/globals.css", "utf8");
const root = css.slice(css.indexOf(":root {"), css.indexOf("@layer base"));

type Rgb = [number, number, number];

function token(name: string): { rgb: Rgb; alpha: number } {
  const match = root.match(new RegExp(`--${name}: oklch\\(([^)]+)\\);`));
  if (!match) throw new Error(`token --${name} not found`);
  const [color, alpha] = match[1].split("/").map((part) => part.trim());
  const [l, c, h] = color.split(/\s+/).map(Number);
  return { rgb: oklchToSrgb(l, c, h), alpha: alpha ? Number.parseFloat(alpha) / 100 : 1 };
}

function oklchToSrgb(l: number, c: number, h: number): Rgb {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  return linear.map((v) => {
    const clamped = Math.min(1, Math.max(0, v));
    return clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055;
  }) as Rgb;
}

const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

function over(top: { rgb: Rgb; alpha: number }, bottom: Rgb): Rgb {
  return top.rgb.map((v, i) => v * top.alpha + bottom[i] * (1 - top.alpha)) as Rgb;
}

function ratio(a: Rgb, b: Rgb) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const SURFACES = ["background", "card", "card-elevated"] as const;

describe("palette contrast", () => {
  for (const surface of SURFACES) {
    const base = token(surface).rgb;

    it.each(["foreground", "muted-foreground", "primary", "group", "destructive"])(
      `%s text on ${surface} is at least 4.5:1`,
      (name) => {
        expect(ratio(token(name).rgb, base)).toBeGreaterThanOrEqual(4.5);
      },
    );

    it.each(["success", "warning", "info", "destructive"])(
      `%s badge text on its soft background over ${surface} is at least 4.5:1`,
      (name) => {
        const soft =
          name === "destructive" ? { ...token(name), alpha: 0.16 } : token(`${name}-soft`);
        expect(ratio(token(name).rgb, over(soft, base))).toBeGreaterThanOrEqual(4.5);
      },
    );

    it(`field borders on ${surface} are at least 3:1`, () => {
      expect(ratio(token("input").rgb, base)).toBeGreaterThanOrEqual(3);
    });
  }

  it("button labels are readable", () => {
    expect(ratio(token("primary-foreground").rgb, token("primary").rgb)).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(ratio(token("group-foreground").rgb, token("group").rgb)).toBeGreaterThanOrEqual(4.5);
  });
});
