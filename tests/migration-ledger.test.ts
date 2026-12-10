import assert from 'node:assert/strict'
import test from 'node:test'
import { decideMigration, migrationChecksum } from '../server/db/migration-ledger.ts'

test('migration checksums are deterministic and pending migrations may run', () => {
  const checksum = migrationChecksum('CREATE TABLE example (id int);')
  assert.match(checksum, /^[a-f\d]{64}$/)
  assert.equal(migrationChecksum('CREATE TABLE example (id int);'), checksum)
  assert.equal(decideMigration(null, checksum), 'apply')
})

test('an interrupted migration resumes but an edited migration is rejected', () => {
  const checksum = migrationChecksum('CREATE TABLE example (id int);')
  assert.equal(decideMigration({ checksum, status: 'started' }, checksum), 'resume')
  assert.equal(decideMigration({ checksum, status: 'applied' }, checksum), 'skip')
  assert.throws(
    () => decideMigration({ checksum, status: 'applied' }, migrationChecksum('DROP TABLE example;')),
    /checksum mismatch/i,
  )
})
