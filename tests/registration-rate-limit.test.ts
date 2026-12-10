import assert from 'node:assert/strict'
import test from 'node:test'
import { consumeRegistrationLimits } from '../server/auth/registrationRateLimit.ts'

test('registration attempts from one client share a persistent network bucket across emails', async () => {
  const attempts = new Map<string, number>()
  const consume = async (bucket: string, policy: { maxAttempts: number }) => {
    const next = (attempts.get(bucket) ?? 0) + 1
    attempts.set(bucket, next)
    return next <= policy.maxAttempts
  }
  const outcomes: boolean[] = []

  for (let index = 0; index < 11; index += 1) {
    outcomes.push(await consumeRegistrationLimits(
      consume,
      `buyer-${index}@example.com`,
      '203.0.113.7',
    ))
  }

  assert.deepEqual(outcomes, [...Array<boolean>(10).fill(true), false])
})

test('registration rate limits isolate different client networks', async () => {
  const attempts = new Map<string, number>()
  const consume = async (bucket: string, policy: { maxAttempts: number }) => {
    const next = (attempts.get(bucket) ?? 0) + 1
    attempts.set(bucket, next)
    return next <= policy.maxAttempts
  }

  for (let index = 0; index < 10; index += 1) {
    await consumeRegistrationLimits(consume, `buyer-${index}@example.com`, '203.0.113.7')
  }
  assert.equal(await consumeRegistrationLimits(consume, 'next@example.com', '203.0.113.7'), false)
  assert.equal(await consumeRegistrationLimits(consume, 'next@example.com', '203.0.113.8'), true)
})
