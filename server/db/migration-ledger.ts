import { createHash } from 'node:crypto'

export type MigrationStatus = 'started' | 'applied'
export interface ExistingMigration {
  checksum: string
  status: MigrationStatus
}
export type MigrationDecision = 'apply' | 'resume' | 'skip'

export function migrationChecksum(source: string): string {
  return createHash('sha256').update(source, 'utf8').digest('hex')
}

export function decideMigration(
  existing: ExistingMigration | null,
  nextChecksum: string,
): MigrationDecision {
  if (!/^[a-f\d]{64}$/.test(nextChecksum)) throw new TypeError('Migration checksum must be a SHA-256 hex digest.')
  if (!existing) return 'apply'
  if (existing.checksum !== nextChecksum) {
    throw new Error('Migration checksum mismatch; never edit a migration that has already started or applied.')
  }
  if (existing.status === 'started') return 'resume'
  if (existing.status === 'applied') return 'skip'
  throw new TypeError('Unknown migration state.')
}
