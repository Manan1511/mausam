# Hostinger setup and rollout

> **Historical:** The project no longer uses Hostinger MySQL or local uploads as its commerce database and media store. Follow [the current Supabase runbook](../SUPABASE+ADMIN.md) for environment variables, migration, rollout, and rollback. Keep this page only for the former Hostinger MySQL deployment record.

This project is a same-origin React/Vite storefront and Express API. The app expects Hostinger-managed MySQL, durable disk storage for uploaded media, and Razorpay. SMTP is optional and only needed to deliver email notifications. There is no Shopify or Netlify runtime in the current architecture.

## Before deployment

- Use a Hostinger Business or Cloud plan with managed Node.js Web Apps. Select Node.js 22 and the Express/server-side app flow.
- Create separate MySQL databases for staging and production. Keep the production database empty until the staging migration and checkout checks pass.
- Optional: create the domain mailbox before configuring SMTP. Confirm the domain and MX records are active.
- Create Razorpay test credentials and configure test-mode webhooks against a public HTTPS staging URL. Localhost cannot receive Razorpay webhooks directly.
- Keep the current production site and domain routing unchanged until staging passes and a rollback path is ready.

Hostinger's managed Node.js deployment supports Business/Cloud plans, Express and Node 22. The platform creates versioned build folders and overwrites managed `hbuilds/` and `public_html/` locations on deploy; do not store uploads or hand-edited configuration there. See [Hostinger Node.js deployment and file structure](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/).

## Create the Node.js app

1. In hPanel, create a new Node.js Web App. If the domain is already attached to another website, follow Hostinger's current migration steps and back it up before removing or replacing that website.
2. Connect the repository or upload the project archive. Select Node.js 22.
3. Set the build command to `npm run build` and the start command to `npm start`.
4. The Express process serves both the API and the Vite build from `dist/client`; the server entry emitted by the build is `dist/server/index.js`. Do not point the public document root at the server source directory.
5. Configure environment variables in the Node.js app's hPanel settings. Do not commit `.env`, paste production secrets into a repository, or put server secrets in any `VITE_*` variable.
6. Set `PUBLIC_ORIGIN` to the exact HTTPS origin (scheme + hostname only, no trailing path). Keep the domain/DNS cutover for after staging.

Hostinger's current guide lists the managed Node versions and shows where build settings and environment variables live. The deployed files in `hbuilds/` and `public_html/` are deployment-managed; use environment variables and the persistent storage path for data that must survive redeploys.

## Configure MySQL

Create a database and database user in hPanel → Websites → Dashboard → Databases → Management. Copy the exact database name, username, password, and host shown in hPanel; Hostinger commonly uses `localhost`, with port `3306`.

Set either these individual variables:

```dotenv
DB_HOST=localhost
DB_PORT=3306
DB_USER=<hPanel database username>
DB_PASSWORD=<database password>
DB_NAME=<hPanel database name>
DB_SSL=false
```

or `DATABASE_URL=mysql://<user>:<percent-encoded-password>@<host>:3306/<database>`. If credentials contain URL-reserved characters, percent-encode them or use the separate variables. Do not set both forms. `DB_SSL=true` enables certificate-verified TLS when the selected database endpoint supports it.

On startup, the server takes a MySQL advisory lock, applies any pending checksum-verified migrations, seeds missing defaults, and only then begins listening. Never edit an already-started/applied migration: add a new migration with a new identifier. The DDL is idempotent because MySQL implicitly commits DDL; interrupted migrations resume by rerunning the idempotent operation. A checksum mismatch intentionally stops startup for operator review.

Hostinger's [MySQL connection guide](https://www.hostinger.com/support/connecting-a-hostinger-mysql-database-to-a-node-js-application/) documents the hPanel database values, environment variables, and restart requirement.

## Configure persistent media

Set `UPLOADS_DIR` to an absolute writable path that is outside both `hbuilds/` and `public_html/`, for example a private directory under the account home. Verify the exact path and permissions in hPanel before relying on it. The server validates image content, creates WebP derivatives, records metadata in MySQL, serves stored media under `/uploads/`, and refuses deletion while referenced by content or products.

The first-run seed records references to the existing bundled artwork in `public/`; it does not duplicate those source files into the upload directory. Future admin uploads go to `UPLOADS_DIR`. Back up the MySQL database and this directory together; a database-only restore can leave product/content media references broken.

## Import the reviewed product catalogue

The repository's `Products/` folder contains the reviewed source material. Run the importer from the project root with the intended non-live database configured and an absolute `UPLOADS_DIR`:

```sh
npm run catalogue:import
```

This default preflight is read-only: it checks the connected database name and existing handles, verifies source-image hashes, estimates optimized WebP output, and prints a safe `targetFingerprint` (SHA-256 of configured host/port/schema) without running migrations or writing files/database rows. Verify from your configuration that the endpoint is the intended development/staging database; the fingerprint binds the later apply confirmation to that endpoint but does not establish that it is non-production. Review conflicts, failures, missing upload files, and byte totals before applying. The reviewed manifest contains 24 products, 39 variants, and 46 included images; 43 image candidates were excluded, and nine products do not yet have a confidently identified photo. The Reed Diffuser and unnamed offer are excluded. All imported products are drafts, unfeatured, unpublished, and have zero stock.

Apply only after confirming the exact development/staging endpoint and reviewing a clean preflight. Use both the precise database name and the full fingerprint reported by that same command:

```sh
npm run catalogue:import -- --apply --expected-database=<exact_DB_NAME> --expected-target=<64-character_SHA-256>
```

The apply command rejects `APP_MODE=live` and database-name or endpoint-fingerprint mismatches, then runs the additive migrations and writes products under an advisory lock. It is resumable and skips matching ledger entries without overwriting later admin edits. A missing derivative is restored only when its reviewed source, pipeline version, and expected bytes match; a modified existing file is reported as a conflict and never overwritten. Do not point it at production as a shortcut.

Prefer running it inside the same Hostinger Node app environment so generated WebP files land directly in persistent `UPLOADS_DIR`. If you apply against the database from a local machine, the media files are written to that machine's configured upload directory; transfer the generated directory tree to Hostinger's `UPLOADS_DIR`, preserving every relative path and filename. Never place uploads in `hbuilds/` or `public_html/`. Verify the stored media URLs after transfer and keep a paired MySQL/upload-directory backup. The nine products without reviewed images need photos added later in `/admin`; stocking and publishing also remain manual admin actions.

## Optional email setup and first admin bootstrap

SMTP is not required to start the site, enable live checkout, or run payment reconciliation. Without SMTP, verification, password-recovery, order, and shipping emails will not be delivered; email outbox entries stay queued and can be processed after SMTP is configured. To enable email, create a Hostinger mailbox, verify its domain/MX setup, then set all five values together:

```dotenv
SMTP_HOST=smtp.hostinger.com
SMTP_PORT=465
SMTP_USER=<full mailbox address>
SMTP_PASSWORD=<mailbox password>
SMTP_FROM=<verified sender address>
```

Port `465` uses implicit TLS. If the account reports a TLS/STARTTLS issue, Hostinger documents port `587` as the alternative. See [Hostinger SMTP settings](https://www.hostinger.com/support/4305847-set-up-hostinger-email-on-your-applications-and-devices/).

Generate independent, high-entropy values for `SESSION_SECRET` and `JOB_RUNNER_SECRET` (at least 32 bytes each). For the first admin only, set `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` (16+ characters) in hPanel before first startup. The server uses a database lock and a persistent one-time marker so later restarts will not recreate or reset that account. After the first successful startup, remove both bootstrap variables and restart. Public registration can create customers only.

Alternatively, an operator with secure database connectivity can run `npm run admin:create` with one-time `NEW_ADMIN_EMAIL` and `NEW_ADMIN_PASSWORD` values. Do not leave these values in shells, CI logs, or persistent environment configuration.

Set `APP_MODE=test` on staging. Once staging is verified, use `APP_MODE=live` in production. Live mode requires HTTPS, MySQL, session/job secrets, and live Razorpay credentials. SMTP is optional. Keep secrets only in hPanel/local ignored `.env`.

The server rejects Razorpay key IDs that do not match the selected mode: `APP_MODE=test` requires an `rzp_test_` key, while `APP_MODE=live` requires an `rzp_live_` key. Razorpay issues separate test and live credentials; do not use live credentials in staging. The server also defaults `TRUST_PROXY_HOPS` to `0`, so forwarded client-IP headers are not trusted automatically. Configure this only after verifying the exact proxy chain on the Hostinger staging deployment; an incorrect hop count can either make every visitor appear to share one address or trust spoofed forwarding data. Hostinger's [CDN visitor-IP guidance](https://www.hostinger.com/support/hostinger-cdn-visitor-ip-addresses-in-logs-and-analytics/) describes how its CDN populates `X-Real-IP` and `X-Forwarded-For`, but verify the path actually used by the Node.js app before setting the value.

## Configure Razorpay

1. Use Razorpay **test** API credentials on staging and separate live credentials only for production.
2. Enable automatic capture in the Razorpay dashboard. The application only treats a payment as fulfillable after it re-fetches provider state and verifies captured status, order ownership, INR currency, and amount.
3. Add the webhook URL `https://<staging-origin>/api/webhooks/razorpay` in Razorpay test mode. Configure the matching `RAZORPAY_WEBHOOK_SECRET` in hPanel. Subscribe to payment authorized/captured/failed, order paid, and refund created/processed/failed events. A single failed payment callback does not release stock; the worker reconciles every payment on the Razorpay order before marking an unpaid checkout failed and releasing its reservation.
   Razorpay defines `attempted` as an order with a payment attempt, so an attempted order with no payment rows remains unresolved and is retried. Only a `created` order with no payments can safely expire as unpaid.
4. Confirm Razorpay test webhooks reach staging and are acknowledged before moving to live mode. The handler verifies the signature over the exact raw request body, deduplicates event IDs, and queues retries for uncertain provider state.
5. Refunds are initiated manually in Razorpay's dashboard. The app syncs refund status; restocking is a separate, explicit audited action in `/admin`.

Razorpay documents the server-created order and browser Checkout flow in its [Standard Checkout integration](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/). Its [webhook guide](https://razorpay.com/docs/webhooks/validate-test/) requires raw-body signature validation, warns that duplicate and out-of-order events occur, and notes that a local server needs a public URL/tunnel to receive webhooks.

## Background jobs and hPanel cron

The Express process runs a database-leased worker on startup and periodically while the app remains alive. This handles mail outbox entries, checkout reconciliation, refund synchronization, and webhook retries. Add a hPanel cron (or another trusted HTTPS scheduler) as a catch-up mechanism:

```text
POST https://<origin>/api/internal/jobs/run
Authorization: Bearer <JOB_RUNNER_SECRET>
Content-Type: application/json
{"maxItems":20}
```

In hPanel → Advanced → Cron Jobs, use a Custom command (or a trusted HTTPS scheduler) every few minutes. A one-line `curl` command can call the endpoint:

```sh
curl --fail --silent --show-error --max-time 45 --request POST 'https://<origin>/api/internal/jobs/run' --header 'Authorization: Bearer <JOB_RUNNER_SECRET>' --header 'Content-Type: application/json' --data '{"maxItems":20}'
```

Keep the bearer value in restricted hPanel cron configuration; do not put it in a public URL, browser, repository, or web-served file. Check queue health with `GET /api/internal/jobs/health` using the same authorization header. Alert on growing `queued`, `processing`, or `failed` counts and stale `oldestAvailableAt` values (`done` and `sent` are terminal success states). A failed job is no longer retried automatically after 12 attempts. Each worker batch also removes at most 500 expired sessions and 500 throttle buckets older than one day.

To inspect failed work, query the matching table in phpMyAdmin:

```sql
SELECT id, job_type, attempts, last_error, updated_at
FROM background_jobs WHERE status = 'failed' ORDER BY updated_at DESC LIMIT 50;

SELECT id, template_key, attempts, last_error, updated_at
FROM email_outbox WHERE status = 'failed' ORDER BY updated_at DESC LIMIT 50;
```

After checking the provider/payment state and the recorded error, a trusted operator can requeue one item. This resets its retry counter and writes an audit record:

```sh
curl --fail --silent --show-error --request POST 'https://<origin>/api/internal/jobs/retry-failed' \
  --header 'Authorization: Bearer <JOB_RUNNER_SECRET>' \
  --header 'Content-Type: application/json' \
  --data '{"queue":"jobs","id":"<failed-item-uuid>"}'
```

Use `"queue":"email"` for an email outbox item. Requeue only after investigating; email delivery is at-least-once and payment reconciliation may still need provider review. hPanel cron schedules use UTC, so account for that if scheduling by clock time. The cron complements the process worker; it is not a substitute for an always-running Node app. See [Hostinger cron setup](https://support.hostinger.com/en/articles/1583465-how-to-set-up-a-cron-job-at-hostinger).

SMTP uses at-least-once delivery semantics: the outbox prevents ordinary duplicate enqueueing and retries failures, but a crash after SMTP accepts an email and before the database marks it sent can still produce a duplicate. Treat SMTP delivery as non-transactional.

## Local development and tests

1. Copy `.env.example` to `.env` and keep `.env` ignored.
2. For design/content browsing without a database, use `APP_MODE=preview`; the frontend shows the preserved local preview catalog and cart.
3. For database-backed checkout, use a disposable local MySQL database, `APP_MODE=test`, Razorpay test keys, an absolute `UPLOADS_DIR`, and strong local secrets. `PUBLIC_ORIGIN` must match the browser origin.
4. Run `npm run dev`; Vite proxies `/api` to the Express `PORT` (default 3000), while the browser uses the Vite `VITE_PORT` (default 5173).
5. Run `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build` before deployment. MySQL integration tests run only when `TEST_DATABASE_URL` points to a dedicated database whose name contains `test`; never point this at staging or production.

## Staging acceptance and domain cutover

- Confirm successful clean deploy, Node process restart, `/api/health`, catalog/content reads, admin login, and uploaded image persistence after restart and redeploy.
- Verify database migrations/seeding did not overwrite an edited product or homepage record. Seeded sample products are drafts with zero stock and must be deliberately configured and published.
- Test account verification/recovery emails and unsubscribe; review job queue health after retries.
- Test checkout on Razorpay test mode: captured payment, failure/cancel, browser callback missing, duplicate/reordered webhooks, uncertain provider response, late payment after reservation release, refund status, and explicit restock.
- Use separate staging and production databases and verify database + upload backups can be restored. Keep production DNS and the current site unchanged until sign-off.
- Before the production switch, configure live keys/webhook secret and verified sender, then run one controlled purchase/refund with the owner. Confirm the owner can access `/admin`, process/shipment states, and the Razorpay dashboard.
- Cut over DNS only after acceptance. Monitor health, job queues, email, payment exceptions, inventory exceptions, and Hostinger CPU/RAM/I/O immediately after launch.

Hostinger keeps only a limited number of successful managed builds, so application rollback is not a database/media rollback. After live orders exist, roll back only to a code release compatible with the current schema, or pause checkout while payment reconciliation continues. Restoring an older database requires reconciling every Razorpay transaction made since that backup before reopening checkout.

## Current rollout status

The application code and local checks are not proof of Hostinger production readiness. Hostinger credentials, staging/production MySQL, persistent disk path, mailbox, Razorpay keys, HTTPS webhook delivery, and paired backup/restore have not been supplied or verified in this workspace. Do not switch the production domain until the acceptance list above is complete.
