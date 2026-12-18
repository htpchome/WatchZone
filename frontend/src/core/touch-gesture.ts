const INTENT_DISTANCE = 12;

/** Classify touch movement once it clears the shared drag threshold. */
export function touchDragAxis(
  deltaX: number,
  deltaY: number,
): "horizontal" | "vertical" | undefined {
  const horizontal = Math.abs(deltaX);
  const vertical = Math.abs(deltaY);
  if (Math.max(horizontal, vertical) < INTENT_DISTANCE) return undefined;
  return vertical >= horizontal ? "vertical" : "horizontal";
}
