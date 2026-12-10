import assert from 'node:assert/strict'
import test from 'node:test'
import { parseMySqlDump } from '../server/migration/mysqlDump.ts'

test('phpMyAdmin INSERT dump parser preserves escaped values, NULLs, and multiple rows', () => {
  const parsed = parseMySqlDump(`-- phpMyAdmin export
    INSERT INTO \`users\` (\`id\`, \`email\`, \`password_hash\`, \`created_at\`) VALUES
    ('user-1', 'o\\'hara@example.test', 'line\\nvalue', '2026-10-23 12:34:56.123'),
    ('user-2', 'two@example.test', NULL, '2026-10-23 12:34:57.000');
    /*!40101 SET NAMES utf8mb4 */;
  `)
  assert.deepEqual(parsed, [{
    table: 'users',
    columns: ['id', 'email', 'password_hash', 'created_at'],
    rows: [
      ['user-1', "o'hara@example.test", 'line\nvalue', '2026-10-23 12:34:56.123'],
      ['user-2', 'two@example.test', null, '2026-10-23 12:34:57.000'],
    ],
  }])
})

test('phpMyAdmin parser ignores semicolons inside strings and accepts schema-qualified tables', () => {
  const parsed = parseMySqlDump("INSERT INTO `old_store`.`content_records` (`content_key`, `payload_json`) VALUES ('homepage', '{\\\"copy\\\":\\\"hello; world\\\"}');")
  assert.equal(parsed[0]?.table, 'content_records')
  assert.equal(parsed[0]?.rows[0]?.[1], '{"copy":"hello; world"}')
})

test('phpMyAdmin parser fails closed on missing column lists and SQL expressions', () => {
  assert.throws(() => parseMySqlDump("INSERT INTO users VALUES ('id');"), /explicit column list/i)
  assert.throws(() => parseMySqlDump("INSERT INTO users (`id`) VALUES (UUID());"), /unsupported value/i)
  assert.throws(() => parseMySqlDump("INSERT INTO `users;drop` (`id`) VALUES ('x');"), /table name/i)
})
