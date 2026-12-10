const RUPEE_AMOUNT_PATTERN = /^\d+(?:\.\d{1,2})?$/

export function formatPaise(paise: number): string {
  if (!Number.isSafeInteger(paise) || paise < 0) {
    throw new TypeError('Amount must be a non-negative integer number of paise.')
  }
  const wholeRupees = Math.floor(paise / 100)
  const fraction = String(paise % 100).padStart(2, '0')
  return `${wholeRupees}.${fraction}`
}

export function parseRupeesToPaise(value: string): number {
  if (!RUPEE_AMOUNT_PATTERN.test(value)) {
    throw new TypeError('Amount must be a non-negative INR decimal with at most two fractional digits.')
  }

  const [whole, fraction = ''] = value.split('.')
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  if (!Number.isSafeInteger(paise)) {
    throw new TypeError('Amount exceeds the supported INR range.')
  }
  return paise
}

export function calculateLineTotal(unitPricePaise: number, quantity: number): number {
  if (!Number.isSafeInteger(unitPricePaise) || unitPricePaise < 0) {
    throw new TypeError('Unit price must be a non-negative integer number of paise.')
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
    throw new RangeError('Quantity must be between 1 and 99.')
  }
  const total = unitPricePaise * quantity
  if (!Number.isSafeInteger(total)) throw new RangeError('Line total exceeds the supported INR range.')
  return total
}

export function calculateSubtotal(lines: ReadonlyArray<{ unitPricePaise: number; quantity: number }>): number {
  let subtotal = 0
  for (const line of lines) {
    subtotal += calculateLineTotal(line.unitPricePaise, line.quantity)
    if (!Number.isSafeInteger(subtotal)) throw new RangeError('Subtotal exceeds the supported INR range.')
  }
  return subtotal
}
