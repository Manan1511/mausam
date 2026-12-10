import assert from 'node:assert/strict'
import test from 'node:test'

const logging = await import('../server/errorLogging.js').catch(() => null)

test('server error logs retain diagnostic codes without recording messages or SQL values', () => {
  assert.ok(logging, 'server error logging module should be available')
  assert.equal(typeof logging.logSafeServerError, 'function')

  const output: string[] = []
  const error = Object.assign(new Error('password=secret-value INSERT INTO users VALUES (\'private-value\')'), {
    code: 'ER_NO_REFERENCED_ROW_2',
    errno: 1452,
    sqlState: '23000',
    sql: 'INSERT INTO users VALUES (\'private-value\')',
    parameters: ['private-value'],
  })

  logging.logSafeServerError('admin.product.update', error, (line) => output.push(line))

  assert.equal(output.length, 1)
  assert.match(output[0]!, /admin\.product\.update/)
  assert.match(output[0]!, /ER_NO_REFERENCED_ROW_2/)
  assert.match(output[0]!, /1452/)
  assert.match(output[0]!, /23000/)
  assert.doesNotMatch(output[0]!, /secret-value|private-value|INSERT INTO|password=/)
})
