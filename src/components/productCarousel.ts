export const FEATURED_CAROUSEL_SPEED = 72

export function advanceCarouselOffset(
  offset: number,
  elapsedMs: number,
  cycleDistance: number,
  pixelsPerSecond: number,
  paused = false,
): number {
  if (paused || cycleDistance <= 0 || elapsedMs <= 0 || pixelsPerSecond <= 0) return offset

  const nextOffset = offset + (elapsedMs / 1000) * pixelsPerSecond
  return nextOffset >= cycleDistance ? nextOffset % cycleDistance : nextOffset
}
