export const CHECKOUT_RESERVATION_MINUTES = 15
export const PAYMENT_REVIEW_DELAY_MS = 30 * 60_000

const RESOLVED_PAYMENT_OUTCOMES = new Set([
  'captured',
  'failed',
  'overpaid',
  'inventory_exception',
  'payment_exception',
  'already_processed',
])

export async function reconcileEveryProviderPayment<T extends { id: string }, Outcome>(
  payments: readonly T[],
  reconcile: (paymentId: string) => Promise<Outcome>,
): Promise<Outcome[]> {
  const outcomes: Outcome[] = []
  for (const payment of payments) outcomes.push(await reconcile(payment.id))
  return outcomes
}

export function hasResolvedPaymentOutcome(outcomes: readonly string[]): boolean {
  return outcomes.some((outcome) => RESOLVED_PAYMENT_OUTCOMES.has(outcome))
}

export function hasUnresolvedPaymentOutcome(outcomes: readonly string[]): boolean {
  return outcomes.some((outcome) => !RESOLVED_PAYMENT_OUTCOMES.has(outcome))
}

export function shouldEscalateUnresolvedPayment(attemptAgeMs: number): boolean {
  return Number.isFinite(attemptAgeMs) && attemptAgeMs >= PAYMENT_REVIEW_DELAY_MS
}
