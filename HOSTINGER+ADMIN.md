# Hostinger + Admin Commerce Runbook

> **Historical:** This guide describes the previous Hostinger MySQL and local-file media backend. The current backend uses Supabase PostgreSQL and Supabase Storage. Use [SUPABASE+ADMIN.md](SUPABASE+ADMIN.md) for setup, migration, deployment, and rollback. Keep this file only as a record of the old system.

Reusable operational and implementation notes for this React/Tailwind/TypeScript storefront with an Express/MySQL commerce backend. This replaces the former Shopify/Netlify architecture. Read [the Hostinger setup guide](docs/HOSTINGER_SETUP.md) for the account setup and deployment checklist.

## Architecture and ownership

- One Node 22 Express process serves the API and Vite output (`dist/client`). `npm run build` emits `dist/server/index.js`; `npm start` runs it. Local Vite proxies `/api` to Express.
- Hostinger managed Business/Cloud Node hosting runs the app; Hostinger MySQL stores commerce and account state. Razorpay handles payments. Optional Hostinger SMTP sends verification, recovery, order, and shipment notices.
- Admin and customer accounts are native password-based accounts. Admins are provisioned only by one-time bootstrap or the protected operator command; public signup always creates customers.
- Product/content data is merchant-owned in MySQL. Uploaded derivatives live in `UPLOADS_DIR`; metadata and references live in MySQL. Existing bundled artwork remains in the deploy's `public/` directory and the database seed refers to those assets.
- A database-leased worker processes payment/reconciliation jobs and email outbox work. The internal job endpoint allows a trusted hPanel cron to catch up after downtime.
- Refunds are created in the Razorpay dashboard and synchronized into the app. Restocking requires an explicit admin action. Coupons, Shopify customer/order imports, and Shopify OAuth are out of scope.

Hostinger's managed Node service supports Business and Cloud plans, Express and Node.js 22. It deploys versioned builds and overwrites managed app/static directories; persistent media must be stored elsewhere. See [Hostinger Node.js app deployment](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/). hPanel provides the MySQL endpoint and credentials; see [Hostinger's MySQL connection guide](https://www.hostinger.com/support/connecting-a-hostinger-mysql-database-to-a-node-js-application/).

## Data model

The InnoDB schema covers users, sessions, one-time auth tokens, addresses, products, variants, carts/lines, orders/items, checkout attempts, payment records, reservations, inventory movements, refunds/restocks, webhook event IDs, content, settings, media, newsletter subscriptions, audit events, background jobs, email outbox entries, guest order links, and persistent throttling.

Products and variants are distinct. Product status controls storefront visibility; variants own price, SKU, options, active state, and stock. The sample catalog is seeded as drafts with no sellable stock. Orders retain immutable product/variant/price/address snapshots so later edits do not rewrite past purchases. Payment status, refund status, and fulfilment status are stored and displayed independently.

The seed uses stable IDs and insert-if-missing behavior. Existing products, homepage records, or settings are not reset on subsequent startups. Do not replace this with an unconditional upsert: it would overwrite merchant edits after every deploy.

## Admin capabilities and access

`/admin` manages:

- Products, variants, INR pricing, compare-at pricing, stock, active state, draft/published status, product media, and featured-product membership.
- Homepage section content, uploaded media metadata, shipping regions/rates/free-shipping threshold, tax settings, contact details, and policy text.
- Orders and manual fulfilment transitions (unfulfilled → shipped → delivered or eligible cancellation), tracking details, payment/refund states, and explicit refund restocking.

Every admin API request checks the server session and role. Mutations additionally require the configured origin and a CSRF token. Order shipping requires captured payment; payment review and inventory exceptions do not silently become fulfillment states.

Bootstrap only the first admin with `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD`; a locked database marker makes the operation one-time. Remove both values from hPanel immediately after successful bootstrap and restart. Later admins should use `npm run admin:create` from a trusted environment with `NEW_ADMIN_EMAIL` and `NEW_ADMIN_PASSWORD`. Keep the generated credentials out of command history and logs. There is no public admin registration or allowlist in this design; the owner provisions the people who should have admin accounts.

Customer passwords use salted scrypt hashes. Session tokens are random and only their hashes are stored. Cookies are HttpOnly, SameSite=Lax, and Secure on HTTPS. Mutations check exact origin plus CSRF; login/recovery/registration and checkout are throttled in MySQL so limits survive process restarts. Password reset invalidates all sessions. Guest order links are high-entropy, time-limited tokens stored only as digests and are removed from the URL after lookup.

## API map

- `GET /api/health`, `GET /api/storefront/status`, `/api/storefront/catalog`, `/api/storefront/homepage`, `/api/storefront/settings`, and `POST /api/storefront/cart`.
- `/api/auth/*` for CSRF, customer registration/login/logout, verification/resend, and password recovery. Admin login uses `/api/auth/admin/login`.
- `/api/account/*` for the signed-in customer's addresses, owned order history, verified guest-order claiming, and secure guest order lookup.
- `/api/checkout/quote`, `/api/checkout/orders`, `/api/checkout/verify`, and `/api/checkout/attempts/:attemptId`.
- `POST /api/webhooks/razorpay` for signed raw-body provider events.
- `/api/admin/*` for content, product, settings, file/media, order/fulfilment, and refund restock actions.
- `POST /api/internal/jobs/run`, `GET /api/internal/jobs/health`, and `POST /api/internal/jobs/retry-failed`, protected by `Authorization: Bearer <JOB_RUNNER_SECRET>`.
- `/api/newsletter/subscribe` and `/api/newsletter/unsubscribe`.

For exact request shapes, use the validators and route handlers as the source of truth. API errors are explicit; the browser must not turn a failed test/live request into preview data.

## Environment and modes

Start from `.env.example`, but configure secrets only in ignored local `.env` or hPanel variables. Never put secret values under `VITE_*`.

| Variable | Purpose |
| --- | --- |
| `APP_MODE` | `preview` (safe bundled catalog/cart), `test` (database-backed test checkout), or `live` (production; requires HTTPS; SMTP is optional). |
| `PORT`, `VITE_PORT` | Express and local Vite ports; defaults 3000 and 5173. |
| `PUBLIC_ORIGIN` | Exact origin used for origin checks and email/action links. |
| `TRUST_PROXY_HOPS` | Number of verified reverse-proxy hops Express may trust for client IPs; default `0`. Confirm the Hostinger Node.js request path on staging first. |
| `DATABASE_URL` or `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, optional `DB_SSL` | MySQL connection. Use one credential format, not both. |
| `SESSION_SECRET`, `JOB_RUNNER_SECRET` | Independent strong secrets, at least 32 bytes. |
| `UPLOADS_DIR` | Absolute persistent writable directory outside Hostinger-managed `hbuilds/` and `public_html/`. |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Provider credentials; use test values in local/staging, live only in production. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Optional. Configure all five together. Hostinger documents `smtp.hostinger.com`, SSL 465, or STARTTLS 587. Without SMTP, email outbox items remain queued until it is configured. |
| `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD` | Optional, one-time first-admin setup. Remove after bootstrap. |
| `NEW_ADMIN_EMAIL`, `NEW_ADMIN_PASSWORD` | Temporary inputs for the trusted `npm run admin:create` command. |
| `TEST_DATABASE_URL` | Optional isolated MySQL integration database; the test guards for `test` in its database name. Never use production. |

`APP_MODE=preview` can browse without a database and uses local preview cart state. Test/live modes fetch merchant content/catalog and persist cart state through the API. A configured backend error is shown, not masked by the preview catalog. Live mode requires database, session/job secrets, Razorpay, and an HTTPS origin. SMTP is optional; without it, verification, recovery, order, and shipment emails are not delivered, and their outbox entries wait for SMTP configuration. Payment and background reconciliation jobs continue to run. Use a separate database and provider credentials for staging.

Razorpay key IDs are checked against the selected mode (`rzp_test_` for test and `rzp_live_` for live). `TRUST_PROXY_HOPS` defaults to `0`; only set it after confirming the actual reverse-proxy chain on staging. Never trust arbitrary `X-Forwarded-For` values, since clients can supply that header themselves.

## Checkout and payment invariants

1. Server-side quote recalculates line totals, tax, delivery, availability, and final INR total in integer paise. The browser returns the quote fingerprint, never an authoritative amount.
2. One active checkout is permitted per cart revision/session. Attempts are idempotent; if Razorpay order creation is ambiguous, the server looks up its unique receipt before another create.
3. Stock is reserved transactionally for 15 minutes. Reservation-expiry reconciliation is scheduled immediately; never release an uncertain/authorized payment merely because a callback is missing. A payment-level failure does not prove the Razorpay order has no other active or successful payment; reconciliation checks the full provider order before releasing stock.
4. Browser verification and webhooks call the same reconciliation logic. A valid signature alone is insufficient: server state is fetched and checked for Razorpay order ownership, amount, currency, and capture.
5. Only a verified captured payment decrements inventory and becomes fulfillable. Duplicate payment attempts are recorded; additional captured payments require owner review/refund. If capture arrives after a reservation was released, inventory is atomically reacquired or the order becomes an explicit paid inventory exception.
6. Unknown provider state is retried. At 30 minutes, unresolved attempts are surfaced for owner review; they are not silently treated as failed. Duplicate and out-of-order webhook events are expected.
7. Refund status is independent of payment/fulfilment. Initiate refunds in Razorpay, allow webhooks/jobs to sync, and restock only after an explicit audited choice. A captured order cannot be marked cancelled until a full refund is synchronized; the admin screen explains this and leaves the cancel action unavailable while a refund is outstanding.

Razorpay's [Checkout integration](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/) uses a server-created order and integer minor currency units. Its [webhook validation guidance](https://razorpay.com/docs/webhooks/validate-test/) requires the exact raw body for HMAC validation and documents duplicate/out-of-order delivery.

## Migrations, deploy, backups, and recovery

- Migrations run automatically before the server listens. The runner takes a MySQL advisory lock and records a SHA-256 checksum plus `started`/`applied` state.
- MySQL DDL auto-commits. Each `up` must therefore be restart-safe/idempotent. If a migration was interrupted, the same `up` runs again. If a checksum differs from the ledger, stop and inspect; never edit/replay an already applied migration to “fix” it.
- Add a new numbered migration for schema evolution. Prefer additive/expand-and-contract changes so both the previous and current application versions can read the schema during rollback.
- Before each deployment, take a verified MySQL backup and a corresponding `UPLOADS_DIR` backup. Test restoring both to staging. Maintain the upload backup outside the deployment directories.
- Hostinger keeps only a small number of successful app builds. That is not a database backup. After live orders exist, rollback to a code release compatible with the current schema, or pause checkout while reconciliation runs. A database restore must be followed by reconciliation of provider transactions since the snapshot.
- On migration/start failure, inspect hPanel deployment logs and database connectivity. Do not repeatedly redeploy an edited migration or delete the migration ledger. Resolve the error with a new safe migration or a reviewed, backed-up repair.
- On a failed image after redeploy, verify `UPLOADS_DIR` is absolute, writable, and persistent; check media metadata and references before changing paths. Never delete a media file just because a path looks unused; the admin endpoint checks product/content references.

## Product catalogue import and media transfer

The reviewed source catalogue is in `Products/`; its typed manifest contains 24 products and 39 variants. The importer accepts 46 reviewed images and deliberately excludes 43 uncertain/duplicate files. Nine products currently have no confidently identified source image. The Reed Diffuser and unnamed offer are excluded because the source did not provide a reliable product/price record. Imported products start as drafts, unfeatured, unpublished, and with zero stock; they do not appear for sale until an admin reviews, stocks, and publishes them.

### If direct remote MySQL from the development computer is blocked

Use the temporary protected importer in `/admin` → **Products** → **Catalogue import**. It executes inside the deployed Express process and uses that app's existing database pool, so the computer does not need a successful remote MySQL connection or permanent `Any Host` access. Deploy the importer code first, sign in as the administrator, start the import, and select the local `Products` folder itself. Only the 46 image paths in the reviewed include manifest are uploaded; every upload must match its reviewed SHA-256. Run all read-only product dry runs and inspect the connected database name before separately confirming apply. Products are processed one per request to fit Hostinger's Node request-time limit and can resume after refresh or a transient failure. After all 24 products are applied, use **Clear staged source photos**; this removes only the temporary originals, not the optimized files used by the storefront. The workflow refuses `APP_MODE=live`, and it never applies automatically after upload or dry-run. Once the import is complete, remove the temporary `Any Host` remote-MySQL permission in hPanel if it is no longer needed.

From the project root, configure a non-live `.env` with the intended database and an absolute writable `UPLOADS_DIR`, then run the read-only preflight:

```sh
npm run catalogue:import
```

The default command checks the active database name, prints a safe SHA-256 `targetFingerprint` for the configured database host/port/schema, checks existing product handles and source-file hashes, and estimates image optimization. It does not run migrations or write database rows/files. Confirm the actual development/staging endpoint from your local configuration; the fingerprint binds the confirmation to that endpoint but does not itself prove the endpoint is non-production. Review `conflictProducts`, `failedProducts`, `missingStorageKeys`, source/image counts, and byte totals. Do not proceed if the target is not the intended development/staging database, if the command reports conflicts, or if `APP_MODE=live`.

For an approved development/staging import, pass both the exact configured database name and the full `targetFingerprint` from that same preflight report:

```sh
npm run catalogue:import -- --apply --expected-database=<exact_DB_NAME> --expected-target=<64-character_SHA-256>
```

Apply refuses live mode or a database name/endpoint fingerprint mismatch, applies the additive checksum-verified migrations, takes an advisory lock, and writes each product and its media metadata/ledger atomically. It is safe to rerun: matching ledger entries are skipped and merchant edits are preserved; an absent derivative is restored only when the reviewed source, pipeline version, and expected output bytes match; a changed existing file is reported as a conflict and never overwritten. Keep the full command output private enough to avoid exposing operational details, even though the report omits credentials.

Run the importer on the same Hostinger environment and configured persistent `UPLOADS_DIR` that will serve the site whenever possible. If the database import ran on another machine, copy every generated file under the importer upload root to Hostinger's `UPLOADS_DIR`, preserving the complete relative path (for example `catalogue/product-webp-v1/<media-id>/<sha256>.webp`). Do not copy these files into `hbuilds/` or `public_html/`, rename them, or regenerate them with a different pipeline. Verify canonical, card, and thumbnail URLs return successfully after transfer and back up the upload directory together with MySQL. A successful database import without those files leaves image URLs broken.

After import, review products and variant prices in `/admin`, add photos for the nine products without a reviewed image, set real inventory, and explicitly publish products when ready. The import does not publish products, set stock, or create live checkout inventory.

Configure a trusted hPanel cron to POST the internal job endpoint every few minutes. Check `/api/internal/jobs/health`, verify queue counts move, and alert on stale `queued`/`processing` work or terminal `failed` rows (`done` and `sent` are success). Each worker batch also prunes up to 500 expired sessions and stale throttling records. After investigating provider state, a failed row may be requeued through the authenticated endpoint; that action resets its attempts and is recorded in the audit log. SMTP delivery is at-least-once: a crash in the tiny interval after SMTP accepts mail and before MySQL records success can duplicate a notification.

## Bugs and fixes encountered in this migration

- Shopify product/GID assumptions crossed frontend types, homepage references, and storefront APIs. Replaced them with native product/variant IDs and rejected legacy Shopify IDs in content validation.
- The existing visual storefront had no account, address, or payment checkout form. Added in-design checkout/account/admin flows while retaining the existing storefront and mobile variant picker.
- Browser-side cart data and client-provided amounts cannot be trusted for commerce. Preview retains its local demo cart; test/live uses session-owned server carts and a fresh server quote.
- A Vite proxy using only `process.env.PORT` missed values loaded from `.env`, causing dev API calls to target the wrong port. Vite now loads local env before resolving the proxy target and rejects invalid ports.
- Missing API responses could appear as success-shaped preview data. API clients now preserve failures and present unavailable/error states instead of silently switching modes.
- Schema migrations cannot rely on a transaction to undo MySQL DDL. The runner records checksums and resumes idempotent operations under a database advisory lock.
- An interrupted Razorpay order-create response could otherwise create a second provider order. Attempts use a unique receipt and recover it with a receipt lookup before a retry.
- A 30-minute reconciliation schedule after a 15-minute inventory reservation could leave stock reserved too long. The initial reconciliation now runs at the 15-minute reservation boundary; 30 minutes is the escalation point for unresolved provider state.
- Reconciliation originally risked stopping after the first captured payment. It now scans all returned provider payments and records additional captures for operator review.
- Payment exceptions and inventory exceptions were initially too easy to conflate. Amount/currency/provider uncertainty is a payment review state; missing/released stock after a valid capture is a separate paid inventory/fulfilment exception.
- A payment-level `failed` event was being treated as proof that the whole Razorpay order had failed, releasing stock before checking other payment attempts. Failed callbacks now retain reservations and queue whole-order reconciliation; background reconciliation also continues for locally failed attempts so delayed captures are not ignored.
- Razorpay's `attempted` order state explicitly means a payment has been attempted and remains until capture. If that order has no payment records in a fetch response, treat it as unresolved and retry; only an untouched `created` order with no payments can be expired as confirmed unpaid.
- `APP_MODE=test` previously accepted live Razorpay credentials, which could permit real charges during testing. Startup now rejects key IDs whose `rzp_test_` / `rzp_live_` prefix does not match the selected mode.
- Registration throttling keyed only by email could be bypassed with many addresses. Registration now has a MySQL-persisted per-network bucket as well as per-email limits; raw client IPs are HMACed before storage. Express proxy trust defaults off and can be enabled only with the verified Hostinger proxy hop count, avoiding blind trust in spoofable forwarding headers.
- Guest checkout needed a return path without creating an account. Confirmation emails now carry a long random guest-order token; only a digest is persisted and the link is time limited.
- Checkout throttling must survive Node restarts and multiple requests. It is persisted in MySQL and scoped by session and, when signed in, customer.
- A Vite development host allowlist had been overly broad. It was removed rather than permitting arbitrary host headers.
- The dependency audit found a high-severity `source-map-js` advisory in a development dependency. `npm audit fix` updated the compatible transitive package; the complete audit now reports zero vulnerabilities.
- Netlify and Shopify runtime files/dependencies/config are obsolete and should not be reintroduced. Old Shopify/Netlify documents remain explicitly historical.

## Local verification and known limits

Run:

```powershell
npm test
npm run typecheck
npm run lint
npm run build
```

MySQL concurrency/auth/schema integration tests are opt-in through `TEST_DATABASE_URL`. An all-green unit/build run does not prove staging connectivity, email delivery, Hostinger filesystem persistence, Razorpay webhook delivery, auto-capture configuration, or production checkout. Complete [the staging acceptance and cutover checklist](docs/HOSTINGER_SETUP.md) before a live launch.

Current rollout assumptions and still-missing external inputs are listed at the end of the Hostinger setup guide. This app intentionally does not migrate historical Shopify customers or orders.

## Historical references

[`SHOPIFY+ADMIN.md`](SHOPIFY+ADMIN.md), [`docs/SHOPIFY_SETUP.md`](docs/SHOPIFY_SETUP.md), and the dated Shopify plan/spec documents are retained only as migration history. Do not use them to configure current runtime, authentication, database, or deployment behavior.
