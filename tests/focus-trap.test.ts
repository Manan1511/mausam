import assert from 'node:assert/strict'
import test from 'node:test'
import { focusTrapTargetIndex } from '../src/utils/focusTrap.ts'

test('focus trap wraps at the first and last focusable controls', () => {
  assert.equal(focusTrapTargetIndex(0, 4, true), 3)
  assert.equal(focusTrapTargetIndex(3, 4, false), 0)
  assert.equal(focusTrapTargetIndex(1, 4, false), null)
  assert.equal(focusTrapTargetIndex(2, 4, true), null)
})

test('focus trap recovers focus that moved outside the dialog', () => {
  assert.equal(focusTrapTargetIndex(-1, 4, true), 3)
  assert.equal(focusTrapTargetIndex(-1, 4, false), 0)
  assert.equal(focusTrapTargetIndex(5, 4, true), 3)
  assert.equal(focusTrapTargetIndex(5, 4, false), 0)
})

test('focus trap focuses the dialog when it has no focusable controls', () => {
  assert.equal(focusTrapTargetIndex(-1, 0, false), -1)
  assert.equal(focusTrapTargetIndex(-1, 0, true), -1)
})
