export interface AddressInput {
  recipientName: string
  phone: string
  line1: string
  line2: string
  city: string
  state: string
  postalCode: string
  countryCode: 'IN'
  isDefault: boolean
}

function readText(value: unknown, label: string, maxLength: number, allowEmpty = false): string {
  if (typeof value !== 'string') throw new TypeError(`${label} is required.`)
  const normalized = value.trim()
  const hasControlCharacters = Array.from(normalized).some((character) => {
    const code = character.codePointAt(0) ?? 0
    return code <= 31 || code === 127
  })
  if ((!allowEmpty && !normalized) || normalized.length > maxLength || hasControlCharacters) {
    throw new TypeError(`${label} is invalid.`)
  }
  return normalized
}

export function validateAddressInput(value: unknown): AddressInput {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TypeError('Provide a delivery address.')
  }
  const input = value as Record<string, unknown>
  const recipientName = readText(input.recipientName, 'Recipient name', 160)
  const phoneInput = readText(input.phone, 'Phone number', 24)
  const phone = phoneInput.replace(/[\s()-]/g, '')
  if (!/^\+?\d{10,13}$/.test(phone)) throw new TypeError('Enter a valid Indian phone number.')
  const line1 = readText(input.line1, 'Address line 1', 240)
  const line2 = readText(input.line2 ?? '', 'Address line 2', 240, true)
  const city = readText(input.city, 'City', 120)
  const state = readText(input.state, 'State', 120)
  const postalCode = readText(input.postalCode, 'Postal code', 12)
  if (!/^[1-9]\d{5}$/.test(postalCode)) throw new TypeError('Enter a valid six-digit Indian postal code.')
  const countryCode = input.countryCode === undefined ? 'IN' : input.countryCode
  if (countryCode !== 'IN') throw new TypeError('Delivery is currently available in India only.')
  if (input.isDefault !== undefined && typeof input.isDefault !== 'boolean') {
    throw new TypeError('The default address setting is invalid.')
  }
  return {
    recipientName,
    phone,
    line1,
    line2,
    city,
    state,
    postalCode,
    countryCode: 'IN',
    isDefault: input.isDefault === true,
  }
}
