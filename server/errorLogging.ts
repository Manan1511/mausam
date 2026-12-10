export type SafeLogWriter = (line: string) => void

function safeErrorFields(error: unknown) {
  if (error === null || typeof error !== 'object') return { errorType: typeof error }

  const value = error as {
    code?: unknown
    errno?: unknown
    sqlState?: unknown
  }
  return {
    errorType: error instanceof TypeError ? 'TypeError' : error instanceof Error ? 'Error' : 'object',
    ...(typeof value.code === 'string' && /^[A-Z][A-Z0-9_]{0,79}$/.test(value.code) ? { code: value.code } : {}),
    ...(typeof value.errno === 'number' && Number.isSafeInteger(value.errno) && value.errno >= 0 && value.errno <= 65_535
      ? { errno: value.errno }
      : {}),
    ...(typeof value.sqlState === 'string' && /^[A-Z0-9]{5}$/.test(value.sqlState) ? { sqlState: value.sqlState } : {}),
  }
}

export function logSafeServerError(event: string, error: unknown, write: SafeLogWriter = (line) => console.error(line)): void {
  const safeEvent = /^[a-zA-Z0-9_.-]{1,80}$/.test(event) ? event : 'server.error'
  write(JSON.stringify({ timestamp: new Date().toISOString(), event: safeEvent, ...safeErrorFields(error) }))
}
