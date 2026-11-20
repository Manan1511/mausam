export function focusTrapTargetIndex(
  activeIndex: number,
  focusableCount: number,
  backwards: boolean,
): number | null {
  if (!Number.isSafeInteger(focusableCount) || focusableCount <= 0) return -1
  if (!Number.isSafeInteger(activeIndex)) return backwards ? focusableCount - 1 : 0
  if (backwards) return activeIndex <= 0 || activeIndex >= focusableCount ? focusableCount - 1 : null
  return activeIndex < 0 || activeIndex >= focusableCount - 1 ? 0 : null
}
