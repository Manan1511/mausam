import assert from 'node:assert/strict'
import test from 'node:test'
import {
  parseMigrationCommandOptions,
  supabaseTargetFingerprint,
  validateMigrationTarget,
} from '../server/commands/migrate-mysql-to-supabase.ts'

test('migration command requires source export and copied upload directory', () => {
  assert.throws(() => parseMigrationCommandOptions([]), /--dump=.*--uploads-source=/)
  assert.deepEqual(parseMigrationCommandOptions(['--help']).help, true)
})

test('migration command binds apply to exact target and protects live cutover', () => {
  const database = { host: 'aws-0-us-east-1.pooler.supabase.com', port: 5432, name: 'postgres', schema: 'mausam' }
  const fingerprint = supabaseTargetFingerprint(database)
  const options = {
    apply: true,
    expectedDatabase: 'postgres',
    expectedTarget: fingerprint,
    confirmCutover: false,
  }
  assert.throws(() => validateMigrationTarget('preview', 'postgres', fingerprint, options), /APP_MODE=test/i)
  assert.throws(() => validateMigrationTarget('live', 'postgres', fingerprint, options), /--confirm-cutover/i)
  assert.throws(() => validateMigrationTarget('test', 'other', fingerprint, options), /database name/i)
  assert.doesNotThrow(() => validateMigrationTarget('test', 'postgres', fingerprint, options))
  assert.doesNotThrow(() => validateMigrationTarget('live', 'postgres', fingerprint, { ...options, confirmCutover: true }))
})

test('migration command refuses apply without explicit target confirmations', () => {
  assert.throws(() => parseMigrationCommandOptions(['--dump=backup.sql', '--uploads-source=uploads', '--apply']), /--expected-database/i)
  assert.throws(() => parseMigrationCommandOptions(['--dump=backup.sql', '--uploads-source=uploads', '--confirm-cutover']), /apply-only/i)
})
