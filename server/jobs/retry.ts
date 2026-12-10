const BASE_RETRY_DELAY_MS = 1_000
const MAX_RETRY_DELAY_MS = 15 * 60_000

export function retryDelayMs(attempt: number): number {
  const safeAttempt = Number.isSafeInteger(attempt) && attempt > 0 ? Math.min(attempt, 20) : 1
  return Math.min(MAX_RETRY_DELAY_MS, BASE_RETRY_DELAY_MS * (2 ** (safeAttempt - 1)))
}
