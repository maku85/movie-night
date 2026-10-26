import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Creature } from "@/components/ui/creature";
import {
  BODIES,
  CREATURE_SEED_PATTERN,
  creatureTraits,
  EAR_STYLES,
  MOUTHS,
  randomCreatureSeed,
} from "@/lib/avatar-creature";

describe("creatures", () => {
  it("random seeds are well-formed and differ", () => {
    const seeds = new Set(Array.from({ length: 50 }, randomCreatureSeed));
    expect(seeds.size).toBe(50);
    for (const seed of seeds) {
      expect(seed).toMatch(CREATURE_SEED_PATTERN);
    }
  });

  it("a seed always draws the same creature", () => {
    expect(creatureTraits("k3f9a2zq")).toEqual(creatureTraits("k3f9a2zq"));
    expect(renderToStaticMarkup(<Creature seed="k3f9a2zq" />)).toBe(
      renderToStaticMarkup(<Creature seed="k3f9a2zq" />),
    );
  });

  it("seeds cover every kind of body, ears and mouth", () => {
    const traits = Array.from({ length: 400 }, (_, index) => creatureTraits(`seed${index}`));
    expect(new Set(traits.map((t) => t.body)).size).toBe(BODIES.length);
    expect(new Set(traits.map((t) => t.ears)).size).toBe(EAR_STYLES.length);
    expect(new Set(traits.map((t) => t.mouth)).size).toBe(MOUTHS.length);
    expect(new Set(traits.map((t) => t.eyes)).size).toBe(3);
  });

  it("draws a decorative svg, with no text", () => {
    const markup = renderToStaticMarkup(<Creature seed="abcd1234" />);
    expect(markup).toContain('aria-hidden="true"');
    expect(markup).not.toContain("<text");
  });
});
