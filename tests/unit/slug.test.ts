import { describe, expect, it } from "vitest";
import { slugify } from "@/lib/slug";

describe("slugify", () => {
  it("lowercases and joins words with dashes", () => {
    expect(slugify("Cinema Club")).toBe("cinema-club");
  });

  it("strips accents and punctuation", () => {
    expect(slugify("  Serata già più bella!  ")).toBe("serata-gia-piu-bella");
  });

  it("falls back when nothing usable is left", () => {
    expect(slugify("!!!")).toBe("group");
    expect(slugify("")).toBe("group");
  });

  it("never exceeds the column length or ends with a dash", () => {
    const slug = slugify(`${"a".repeat(119)} b`);
    expect(slug.length).toBeLessThanOrEqual(120);
    expect(slug.endsWith("-")).toBe(false);
  });
});
