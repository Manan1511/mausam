export interface RateLimitState {
  windowStartedAt: number
  attempts: number
  blockedUntil: number | null
}

export interface RateLimitPolicy {
  maxAttempts: number
  windowMs: number
  blockMs: number
}

function assertPolicy(policy: RateLimitPolicy): void {
  if (!Number.isSafeInteger(policy.maxAttempts) || policy.maxAttempts < 1 ||
    !Number.isSafeInteger(policy.windowMs) || policy.windowMs < 1 ||
    !Number.isSafeInteger(policy.blockMs) || policy.blockMs < 1) {
    throw new RangeError('Rate-limit policy values must be positive integers.')
  }
}

export function isRateLimited(state: RateLimitState | null, nowMs: number): boolean {
  return Boolean(state?.blockedUntil && nowMs < state.blockedUntil)
}

export function advanceFailureWindow(
  current: RateLimitState | null,
  nowMs: number,
  policy: RateLimitPolicy,
): RateLimitState {
  assertPolicy(policy)
  if (!Number.isSafeInteger(nowMs) || nowMs < 0) throw new RangeError('Rate-limit time must be a non-negative integer.')
  if (isRateLimited(current, nowMs)) return current as RateLimitState

  if (!current || nowMs - current.windowStartedAt >= policy.windowMs) {
    return { windowStartedAt: nowMs, attempts: 1, blockedUntil: null }
  }

  const attempts = current.attempts + 1
  return {
    windowStartedAt: current.windowStartedAt,
    attempts,
    blockedUntil: attempts >= policy.maxAttempts ? nowMs + policy.blockMs : null,
  }
}
