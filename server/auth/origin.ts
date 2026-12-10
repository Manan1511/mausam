export function isAllowedOrigin(origin: string | undefined, expectedOrigin: string): boolean {
  if (!origin || !expectedOrigin || origin === 'null') return false
  try {
    const candidate = new URL(origin)
    const expected = new URL(expectedOrigin)
    return candidate.origin === origin && expected.origin === expectedOrigin && candidate.origin === expected.origin
  } catch {
    return false
  }
}
