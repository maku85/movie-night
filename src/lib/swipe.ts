export type SwipeDecision = "like" | "dismiss";

/** A drag counts as a choice once it covers this share of the card's width. */
export const SWIPE_THRESHOLD = 0.3;

/** Right adds to the list, left dismisses; a short drag is neither. */
export function decideSwipe(dx: number, width: number): SwipeDecision | null {
  if (width <= 0 || Math.abs(dx) < width * SWIPE_THRESHOLD) {
    return null;
  }
  return dx > 0 ? "like" : "dismiss";
}

/** The arrow keys mirror the gestures; any other key, or one with a modifier, is not ours. */
export function decisionForKey(
  event: Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey">,
): SwipeDecision | null {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
    return null;
  }
  if (event.key === "ArrowRight") {
    return "like";
  }
  return event.key === "ArrowLeft" ? "dismiss" : null;
}
