import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import test from 'node:test'
import { loadConfig } from '../server/config.ts'
import { createDatabasePool } from '../server/db/pool.ts'
import { migrations } from '../server/db/schema.ts'
import { runMigrations } from '../server/db/migrations.ts'
import {
  createCustomerAccount,
  createSession,
  getSessionByToken,
  issuePasswordResetToken,
  resetPassword,
  verifyEmailToken,
} from '../server/auth/service.ts'
import { createAddress, deleteAddress, updateAddress } from '../server/account/service.ts'
import { mutateCart, StorefrontError } from '../server/storefront/service.ts'
import { CheckoutError, prepareCheckout, quoteCheckout } from '../server/checkout/service.ts'

const testDatabaseUrl = process.env.TEST_DATABASE_URL

test('isolated PostgreSQL migrations create the commerce schema and are repeatable', { skip: !testDatabaseUrl }, async () => {
  const config = loadConfig({
    APP_MODE: 'test',
    DATABASE_URL: testDatabaseUrl,
    SESSION_SECRET: 't'.repeat(48),
    JOB_RUNNER_SECRET: 'j'.repeat(48),
    UPLOADS_DIR: path.resolve('test-uploads'),
    RAZORPAY_KEY_ID: 'rzp_test_placeholder',
    RAZORPAY_KEY_SECRET: 'r'.repeat(32),
    RAZORPAY_WEBHOOK_SECRET: 'w'.repeat(32),
  })
  assert.ok(config.database)
  assert.match(config.database.name, /test/i, 'TEST_DATABASE_URL must target a dedicated database with "test" in its name')
  const pool = createDatabasePool(config.database)

  try {
    await runMigrations(pool, migrations)
    await runMigrations(pool, migrations)
    const [rows] = await pool.query<Array<{ total: number }>>(
      "SELECT COUNT(*) AS total FROM information_schema.tables WHERE table_schema = current_schema() AND table_name IN ('users', 'products', 'orders', 'background_jobs')",
    )
    assert.equal(Number(rows[0]?.total), 4)
  } finally {
    await pool.end()
  }
})

test('password reset invalidates sessions and email verification is one-time', { skip: !testDatabaseUrl }, async () => {
  const config = loadConfig({
    APP_MODE: 'test',
    DATABASE_URL: testDatabaseUrl,
    SESSION_SECRET: 't'.repeat(48),
    JOB_RUNNER_SECRET: 'j'.repeat(48),
    UPLOADS_DIR: path.resolve('test-uploads'),
    RAZORPAY_KEY_ID: 'rzp_test_placeholder',
    RAZORPAY_KEY_SECRET: 'r'.repeat(32),
    RAZORPAY_WEBHOOK_SECRET: 'w'.repeat(32),
  })
  assert.ok(config.database)
  assert.match(config.database.name, /test/i, 'TEST_DATABASE_URL must target a dedicated database with "test" in its name')
  const pool = createDatabasePool(config.database)
  const email = `auth-${randomUUID()}@example.test`

  try {
    await runMigrations(pool, migrations)
    const created = await createCustomerAccount(pool, {
      email,
      password: 'AtelierPassphrase1!',
      role: 'admin',
    }, 'http://localhost:5173', 's'.repeat(48), '127.0.0.1')
    assert.ok(created)
    const [userRows] = await pool.query<Array<{ role: string; email_verified_at: Date | null }>>(
      'SELECT role, email_verified_at FROM users WHERE id = ?',
      [created.userId],
    )
    assert.equal(userRows[0]?.role, 'customer')
    assert.equal(userRows[0]?.email_verified_at, null)
    assert.equal(await verifyEmailToken(pool, created.verificationToken), true)
    assert.equal(await verifyEmailToken(pool, created.verificationToken), false)

    const session = await createSession(pool, created.userId)
    assert.ok(await getSessionByToken(pool, session.token))
    const reset = await issuePasswordResetToken(pool, email, 'http://localhost:5173', 's'.repeat(48))
    assert.ok(reset)
    assert.equal(await resetPassword(pool, reset.token, 'AtelierPassphrase2!'), true)
    assert.equal(await getSessionByToken(pool, session.token), null)
  } finally {
    await pool.query('DELETE FROM email_outbox WHERE recipient = ?', [email])
    await pool.query('DELETE FROM users WHERE email = ?', [email])
    await pool.end()
  }
})

test('address records are scoped to their owner and cart IDs cannot cross sessions', { skip: !testDatabaseUrl }, async () => {
  const config = loadConfig({
    APP_MODE: 'test',
    DATABASE_URL: testDatabaseUrl,
    SESSION_SECRET: 't'.repeat(48),
    JOB_RUNNER_SECRET: 'j'.repeat(48),
    UPLOADS_DIR: path.resolve('test-uploads'),
    RAZORPAY_KEY_ID: 'rzp_test_placeholder',
    RAZORPAY_KEY_SECRET: 'r'.repeat(32),
    RAZORPAY_WEBHOOK_SECRET: 'w'.repeat(32),
  })
  assert.ok(config.database)
  assert.match(config.database.name, /test/i, 'TEST_DATABASE_URL must target a dedicated database with "test" in its name')
  const pool = createDatabasePool(config.database)
  const suffix = randomUUID()
  const emailOne = `owner-${suffix}@example.test`
  const emailTwo = `other-${suffix}@example.test`
  const productId = randomUUID()
  const addressPayload = {
    recipientName: 'Asha Rao', phone: '+919876543210', line1: '12 Rose Lane', line2: '',
    city: 'Mumbai', state: 'Maharashtra', postalCode: '400001', countryCode: 'IN', isDefault: true,
  }

  try {
    await runMigrations(pool, migrations)
  const one = await createCustomerAccount(pool, { email: emailOne, password: 'AtelierPassphrase1!' }, 'http://localhost:5173', 's'.repeat(48), '127.0.0.1')
  const two = await createCustomerAccount(pool, { email: emailTwo, password: 'AtelierPassphrase2!' }, 'http://localhost:5173', 's'.repeat(48), '127.0.0.1')
    assert.ok(one && two)
    const address = await createAddress(pool, one.userId, addressPayload)
    assert.equal(await updateAddress(pool, two.userId, address.id, { ...addressPayload, city: 'Delhi' }), null)
    assert.equal(await deleteAddress(pool, two.userId, address.id), false)

    const sessionOne = await createSession(pool, one.userId)
    const sessionTwo = await createSession(pool, two.userId)
    const variantId = randomUUID()
    await pool.execute(
      `INSERT INTO products (id, handle, title, category, description, status, specs_json)
       VALUES (?, ?, 'Integration Product', 'candles', 'Test item', 'published', '{}')`,
      [productId, `integration-${suffix}`],
    )
    await pool.execute(
      `INSERT INTO product_variants (id, product_id, title, price_paise, stock_quantity, options_json)
       VALUES (?, ?, 'Standard', 1250, 2, '{}')`,
      [variantId, productId],
    )
    const cart = await mutateCart(pool, { id: sessionOne.id, userId: one.userId }, {
      action: 'add', variantId, quantity: 1,
    })
    await assert.rejects(
      mutateCart(pool, { id: sessionTwo.id, userId: two.userId }, { action: 'read', cartId: cart.id }),
      (error: unknown) => error instanceof StorefrontError && error.code === 'not_found',
    )
    await pool.execute('DELETE FROM sessions WHERE id IN (?, ?)', [sessionOne.id, sessionTwo.id])
    await pool.execute('DELETE FROM products WHERE id = ?', [productId])
  } finally {
    await pool.execute('DELETE FROM users WHERE email IN (?, ?)', [emailOne, emailTwo])
    await pool.execute('DELETE FROM products WHERE id = ?', [productId])
    await pool.execute('DELETE FROM email_outbox WHERE recipient IN (?, ?)', [emailOne, emailTwo])
    await pool.end()
  }
})

test('checkout permits only one active reservation across all carts in a session', { skip: !testDatabaseUrl }, async () => {
  const config = loadConfig({
    APP_MODE: 'test',
    DATABASE_URL: testDatabaseUrl,
    SESSION_SECRET: 't'.repeat(48),
    JOB_RUNNER_SECRET: 'j'.repeat(48),
    UPLOADS_DIR: path.resolve('test-uploads'),
    RAZORPAY_KEY_ID: 'rzp_test_placeholder',
    RAZORPAY_KEY_SECRET: 'r'.repeat(32),
    RAZORPAY_WEBHOOK_SECRET: 'w'.repeat(32),
  })
  assert.ok(config.database)
  assert.match(config.database.name, /test/i, 'TEST_DATABASE_URL must target a dedicated database with "test" in its name')
  const pool = createDatabasePool(config.database)
  const firstCartId = randomUUID()
  const secondCartId = randomUUID()
  const orderId = randomUUID()
  const attemptId = randomUUID()
  let sessionId: string | null = null
  let schemaReady = false

  try {
    await runMigrations(pool, migrations)
    schemaReady = true
    const session = await createSession(pool, null, null)
    sessionId = session.id
    for (const cartId of [firstCartId, secondCartId]) {
      await pool.execute(
        `INSERT INTO carts (id, session_id, status, revision, expires_at)
         VALUES (?, ?, 'active', 0, CURRENT_TIMESTAMP(3) + INTERVAL '1 day')`,
        [cartId, session.id],
      )
    }
    await pool.execute(
      `INSERT INTO orders
       (id, order_number, session_id, cart_id, email, phone, subtotal_paise, shipping_paise, tax_paise,
        total_paise, address_snapshot, items_snapshot)
       VALUES (?, ?, ?, ?, 'guest@example.test', '+919876543210', 1000, 0, 0, 1000, '{}', '[]')`,
      [orderId, `MA-${randomUUID().replaceAll('-', '').slice(0, 24)}`, session.id, firstCartId],
    )
    await pool.execute(
      `INSERT INTO checkout_attempts
       (id, order_id, cart_id, cart_revision, quote_fingerprint, receipt, status, amount_paise, reservation_expires_at)
       VALUES (?, ?, ?, 0, ?, ?, 'pending', 1000, CURRENT_TIMESTAMP(3) + INTERVAL '15 minutes')`,
      [attemptId, orderId, firstCartId, 'a'.repeat(64), `rcpt-${randomUUID().replaceAll('-', '').slice(0, 24)}`],
    )

    await assert.rejects(
      prepareCheckout(pool, { id: session.id, user: null }, {
        cartId: secondCartId,
        quoteFingerprint: 'b'.repeat(64),
        email: 'guest@example.test',
        phone: '+919876543210',
        address: {
          recipientName: 'Asha Rao', phone: '+919876543210', line1: '12 Rose Lane', line2: '',
          city: 'Mumbai', state: 'Maharashtra', postalCode: '400001', countryCode: 'IN', isDefault: false,
        },
      }),
      (error: unknown) => error instanceof CheckoutError && error.code === 'attempt_in_progress',
    )
  } finally {
    if (schemaReady) {
      await pool.execute('DELETE FROM checkout_attempts WHERE id = ?', [attemptId])
      await pool.execute('DELETE FROM orders WHERE id = ?', [orderId])
      await pool.execute('DELETE FROM carts WHERE id IN (?, ?)', [firstCartId, secondCartId])
      if (sessionId) await pool.execute('DELETE FROM sessions WHERE id = ?', [sessionId])
    }
    await pool.end()
  }
})

test('successful checkout persists its attempt and inventory reservation with PostgreSQL foreign keys enabled', { skip: !testDatabaseUrl }, async () => {
  const config = loadConfig({
    APP_MODE: 'test',
    DATABASE_URL: testDatabaseUrl,
    SESSION_SECRET: 't'.repeat(48),
    JOB_RUNNER_SECRET: 'j'.repeat(48),
    UPLOADS_DIR: path.resolve('test-uploads'),
    RAZORPAY_KEY_ID: 'rzp_test_placeholder',
    RAZORPAY_KEY_SECRET: 'r'.repeat(32),
    RAZORPAY_WEBHOOK_SECRET: 'w'.repeat(32),
  })
  assert.ok(config.database)
  assert.match(config.database.name, /test/i, 'TEST_DATABASE_URL must target a dedicated database with "test" in its name')
  const pool = createDatabasePool(config.database)
  const suffix = randomUUID()
  const productId = randomUUID()
  const variantId = randomUUID()
  const cartId = randomUUID()
  let sessionId: string | null = null
  let orderId: string | null = null
  let attemptId: string | null = null
  let schemaReady = false
  const address = {
    recipientName: 'Asha Rao', phone: '+919876543210', line1: '12 Rose Lane', line2: '',
    city: 'Mumbai', state: 'Maharashtra', postalCode: '400001', countryCode: 'IN', isDefault: false,
  }

  try {
    await runMigrations(pool, migrations)
    schemaReady = true
    await pool.execute(
      `INSERT INTO site_settings (setting_key, value_json, revision) VALUES
       ('shipping', ?, 1), ('tax', ?, 1)`,
      [JSON.stringify({ enabled: true, flatRatePaise: 0, freeShippingThresholdPaise: null, serviceRegions: ['IN'], allowedPostalCodes: [] }),
        JSON.stringify({ inclusive: true, rateBasisPoints: 0 })],
    )
    const session = await createSession(pool, null, null)
    sessionId = session.id
    await pool.execute(
      `INSERT INTO products (id, handle, title, category, description, status, specs_json)
       VALUES (?, ?, 'Checkout Integration Candle', 'candles', 'Test item', 'published', '{}')`,
      [productId, `checkout-${suffix}`],
    )
    await pool.execute(
      `INSERT INTO product_variants (id, product_id, title, price_paise, stock_quantity, options_json)
       VALUES (?, ?, 'Standard', 1250, 2, '{}')`,
      [variantId, productId],
    )
    await pool.execute(
      `INSERT INTO carts (id, session_id, status, revision, expires_at)
       VALUES (?, ?, 'active', 1, CURRENT_TIMESTAMP(3) + INTERVAL '1 day')`,
      [cartId, session.id],
    )
    await pool.execute('INSERT INTO cart_lines (cart_id, variant_id, quantity) VALUES (?, ?, 1)', [cartId, variantId])

    const sessionContext = { id: session.id, user: null }
    const checkoutInput = { cartId, email: 'checkout@example.test', phone: address.phone, address }
    const quote = await quoteCheckout(pool, sessionContext, checkoutInput)
    const prepared = await prepareCheckout(pool, sessionContext, {
      ...checkoutInput,
      quoteFingerprint: quote.fingerprint,
    })
    orderId = prepared.attempt.orderId
    attemptId = prepared.attempt.attemptId

    const [rows] = await pool.execute<Array<{ checkout_attempt_id: string; variant_id: string; quantity: number; status: string }>>(
      'SELECT checkout_attempt_id, variant_id, quantity, status FROM inventory_reservations WHERE checkout_attempt_id = ?',
      [attemptId],
    )
    assert.deepEqual(rows.map((row) => ({
      checkoutAttemptId: row.checkout_attempt_id,
      variantId: row.variant_id,
      quantity: Number(row.quantity),
      status: row.status,
    })), [{ checkoutAttemptId: attemptId, variantId, quantity: 1, status: 'reserved' }])
  } finally {
    if (schemaReady) {
      if (attemptId) {
        await pool.execute('DELETE FROM inventory_reservations WHERE checkout_attempt_id = ?', [attemptId])
        await pool.execute('DELETE FROM background_jobs WHERE job_key = ?', [`checkout-reconcile:${attemptId}`])
        await pool.execute('DELETE FROM checkout_attempts WHERE id = ?', [attemptId])
      }
      if (orderId) await pool.execute('DELETE FROM orders WHERE id = ?', [orderId])
      await pool.execute('DELETE FROM carts WHERE id = ?', [cartId])
      await pool.execute('DELETE FROM products WHERE id = ?', [productId])
      if (sessionId) await pool.execute('DELETE FROM sessions WHERE id = ?', [sessionId])
    }
    await pool.end()
  }
})
