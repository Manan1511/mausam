import assert from 'node:assert/strict'
import test from 'node:test'
import { customerRouteForPath } from '../src/account/customerRoutes.ts'

test('customer routes are exact and do not shadow the storefront', () => {
  assert.equal(customerRouteForPath('/account'), 'account')
  assert.equal(customerRouteForPath('/account/orders'), 'account')
  assert.equal(customerRouteForPath('/login'), 'login')
  assert.equal(customerRouteForPath('/register'), 'register')
  assert.equal(customerRouteForPath('/forgot-password'), 'forgot-password')
  assert.equal(customerRouteForPath('/reset-password'), 'reset-password')
  assert.equal(customerRouteForPath('/verify-email'), 'verify-email')
  assert.equal(customerRouteForPath('/login/admin'), null)
  assert.equal(customerRouteForPath('/shop'), null)
})
