import { describe, expect, it } from "vitest";
import { decideSwipe, decisionForKey, SWIPE_THRESHOLD } from "@/lib/swipe";

const key = (
  name: string,
  modifiers: Partial<Record<"altKey" | "ctrlKey" | "metaKey" | "shiftKey", boolean>> = {},
) => ({
  key: name,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  ...modifiers,
});

describe("decideSwipe", () => {
  const width = 300;
  const edge = width * SWIPE_THRESHOLD;

  it("a drag to the right past the threshold adds, to the left dismisses", () => {
    expect(decideSwipe(edge, width)).toBe("like");
    expect(decideSwipe(-edge, width)).toBe("dismiss");
    expect(decideSwipe(width, width)).toBe("like");
  });

  it("a short drag is neither", () => {
    expect(decideSwipe(edge - 1, width)).toBeNull();
    expect(decideSwipe(-(edge - 1), width)).toBeNull();
    expect(decideSwipe(0, width)).toBeNull();
  });

  it("a card with no width decides nothing", () => {
    expect(decideSwipe(500, 0)).toBeNull();
  });
});

describe("decisionForKey", () => {
  it("the arrows mirror the gestures", () => {
    expect(decisionForKey(key("ArrowRight"))).toBe("like");
    expect(decisionForKey(key("ArrowLeft"))).toBe("dismiss");
  });

  it("other keys, and arrows with a modifier (browser shortcuts), are left alone", () => {
    expect(decisionForKey(key("ArrowUp"))).toBeNull();
    expect(decisionForKey(key("Enter"))).toBeNull();
    expect(decisionForKey(key("ArrowLeft", { altKey: true }))).toBeNull();
    expect(decisionForKey(key("ArrowRight", { metaKey: true }))).toBeNull();
  });
});
