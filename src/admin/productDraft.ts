const MAX_PRICE_PAISE = 100_000_000_000

export function parsePaiseInput(value: string): number | null {
  const normalized = value.trim()
  if (!normalized) return null
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(normalized)) {
    throw new TypeError('Enter a valid product price with no more than two decimal places.')
  }
  const [whole = '0', fraction = ''] = normalized.split('.')
  const paise = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0') || '0')
  if (paise > BigInt(MAX_PRICE_PAISE)) throw new TypeError('The product price is too high.')
  return Number(paise)
}

export function formatPaiseInput(value: number | null): string {
  if (value === null) return ''
  if (!Number.isSafeInteger(value) || value < 0) throw new TypeError('The product price is invalid.')
  const rupees = Math.floor(value / 100)
  const paise = String(value % 100).padStart(2, '0')
  return `${rupees}.${paise}`
}

export function parseVariantOptions(value: string): Record<string, string> {
  const normalized = value.trim()
  if (!normalized) return {}
  const entries = normalized.split(';').map((part) => {
    const separator = part.indexOf('=')
    if (separator <= 0) throw new TypeError('Enter variant options as Name=value pairs separated by semicolons.')
    const name = part.slice(0, separator).trim()
    const optionValue = part.slice(separator + 1).trim()
    if (!name || !optionValue || name.length > 80 || optionValue.length > 100 ||
      Array.from(name + optionValue).some((character) => {
        const code = character.codePointAt(0) ?? 0
        return code < 32 || code === 127
      })) throw new TypeError('Variant options are invalid.')
    return [name, optionValue] as const
  })
  if (entries.length > 10) throw new TypeError('A variant may have no more than ten options.')
  const result: Record<string, string> = {}
  for (const [name, optionValue] of entries) {
    if (Object.hasOwn(result, name)) throw new TypeError('Variant option names must be unique with no duplicates.')
    result[name] = optionValue
  }
  return result
}

export function formatVariantOptions(options: Record<string, string>): string {
  return Object.entries(options).map(([name, value]) => `${name}=${value}`).join('; ')
}
