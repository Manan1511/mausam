export interface QueueEntry {
  id: string
  kind: 'job' | 'email'
  attempts: number
}

export interface QueueBatchResult {
  processed: number
  retried: number
  failed: number
}

interface QueueBatchDependencies {
  limit: number
  claim(): Promise<QueueEntry | null>
  process(entry: QueueEntry): Promise<void>
  complete(entry: QueueEntry): Promise<void>
  retry(entry: QueueEntry, error: unknown): Promise<'retried' | 'failed'>
}

export async function runQueueBatch(dependencies: QueueBatchDependencies): Promise<QueueBatchResult> {
  const limit = Math.max(1, Math.min(50, Math.trunc(dependencies.limit)))
  const result: QueueBatchResult = { processed: 0, retried: 0, failed: 0 }
  for (let index = 0; index < limit; index += 1) {
    const entry = await dependencies.claim()
    if (!entry) break
    try {
      await dependencies.process(entry)
      await dependencies.complete(entry)
      result.processed += 1
    } catch (error) {
      result[await dependencies.retry(entry, error)] += 1
    }
  }
  return result
}
