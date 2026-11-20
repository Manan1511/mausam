export function canCancelOrder(fulfillmentStatus: string, paymentStatus: string, refundStatus: string): boolean {
  if (!['unfulfilled', 'processing'].includes(fulfillmentStatus)) return false
  if (paymentStatus === 'failed') return true
  return ['paid', 'partially_refunded', 'refunded'].includes(paymentStatus) && refundStatus === 'refunded'
}

export function cancellationRefundNotice(paymentStatus: string, refundStatus: string): string | null {
  if (!['paid', 'partially_refunded', 'refunded'].includes(paymentStatus) || refundStatus === 'refunded') return null
  return 'Initiate a full refund in Razorpay and wait for the refund status to sync before cancelling fulfilment.'
}
