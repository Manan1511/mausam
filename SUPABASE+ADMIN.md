# Supabase + Admin Runbook

Current setup and migration guide for the Mausam Artwork storefront.

## Current architecture

- Hostinger runs the Node.js 22 Express app and serves the React storefront from the same origin.
- Supabase PostgreSQL stores accounts, sessions, products, carts, orders, payments, inventory, content, settings, media metadata, subscriptions, audit entries, and jobs.
- The app uses its existing password and database-backed session system. It does not use Supabase Auth.
- Supabase Storage holds admin-uploaded and catalogue images. The `mausam-media` bucket is public-read so storefront images can load directly. The Express server performs uploads and deletes with a server-only Supabase secret key.
- Razorpay and Hostinger SMTP remain unchanged. Razorpay stays server-verified; SMTP remains optional.
- Hostinger MySQL and its uploaded files remain the rollback source until the new setup passes the cutover checks.

## Request security and commerce middleware

- Helmet sets the browser security headers, including a restrictive Content Security Policy. Executable inline scripts are blocked; the static JSON-LD block is allowed by its content hash. Razorpay Checkout and the site's Google Fonts are explicitly allowed. Recheck the policy when adding any external script or checkout provider.
- Every state-changing browser request under `/api` must have the exact configured `PUBLIC_ORIGIN`, the HttpOnly session cookie, and a valid HMAC CSRF token. Route handlers still enforce the relevant customer/admin role, email verification, and record ownership. Razorpay webhooks instead require a valid signature over the raw request bytes; internal job endpoints require their bearer secret.
- API responses use `Cache-Control: no-store`. JSON requests are capped at 256 KB and raw image uploads at 10 MB; oversized bodies return HTTP 413. Uploads are decoded and re-encoded as WebP before Storage writes.
- Admin content and media writes use the Express session and CSRF guard. Supabase Storage is public-read for storefront imagery; writes and deletes stay server-side using the secret key. Keep the `mausam` database schema outside Supabase's exposed Data API schemas and revoke API-role access.
- On Hostinger Node.js behind Hostinger CDN, set `TRUST_PROXY_HOPS=1` in hPanel so per-visitor limits use the forwarded client address. Keep `0` for a direct local run. Verify the proxy chain before trusting a different proxy; see [Hostinger's CDN IP guidance](https://www.hostinger.com/support/hostinger-cdn-visitor-ip-addresses-in-logs-and-analytics/).

The app connects to PostgreSQL through Supabase's **Session Pooler** on port `5432`. This pooler supports persistent server connections and IPv4-only hosts such as managed Hostinger apps. See [Supabase connection options](https://supabase.com/docs/guides/database/connecting-to-postgres).

## Create Supabase projects

Create separate **staging** and **production** projects under the client's Supabase organization. Keep project ownership with the client so it can transfer the project independently from this development account.

For each project:

1. In **Connect**, select the **Session Pooler** connection string. Do not use a direct database hostname for Hostinger if it resolves only to IPv6.
2. Copy the connection string into the server environment as `DATABASE_URL`. Replace the password and URL-encode reserved characters such as `@`, `:`, `/`, `#`, and `%`.
3. Set `DB_SSL=true`, `DB_SSL_CA_PATH=server/certs/supabase-prod-ca-2021.crt`, and `DB_SCHEMA=mausam`. The official Supabase server root certificate is included in the project; PostgreSQL TLS certificate verification remains enabled.
4. In Storage, create a public bucket named `mausam-media`.
5. Add `SUPABASE_URL`, the project's server-only secret key as `SUPABASE_SECRET_KEY`, and `SUPABASE_STORAGE_BUCKET=mausam-media`.
6. Do not add the secret key to any `VITE_*` variable, frontend file, browser request, or source control. The browser reads images from public object URLs; all writes go through the authenticated Express admin API.
7. Keep the `mausam` schema private. Do not add it to the Supabase Data API's exposed schemas. The migration also revokes schema access from `PUBLIC`, `anon`, and `authenticated` when those roles exist.

Supabase public buckets allow anonymous object reads. Upload and delete access still requires server credentials or explicit Storage policies. See [Storage access control](https://supabase.com/docs/guides/storage/security/access-control).

## Environment variables

Copy `.env.example` to `.env` for local use. Add the same values to the Hostinger Node.js app environment for each deployment. Do not commit `.env`.

```dotenv
APP_MODE=test
PUBLIC_ORIGIN=https://staging.example.com
# Hostinger CDN: 1. Direct local run: 0.
TRUST_PROXY_HOPS=1

DATABASE_URL=postgresql://postgres.<project-ref>:<encoded-password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
DB_SSL=true
DB_SSL_CA_PATH=server/certs/supabase-prod-ca-2021.crt
DB_SCHEMA=mausam

SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_SECRET_KEY=<server-only-secret-key>
SUPABASE_STORAGE_BUCKET=mausam-media

SESSION_SECRET=<random-secret-at-least-32-bytes>
JOB_RUNNER_SECRET=<different-random-secret-at-least-32-bytes>

RAZORPAY_KEY_ID=rzp_test_<test-key-id>
RAZORPAY_KEY_SECRET=<test-key-secret>
RAZORPAY_WEBHOOK_SECRET=<webhook-signing-secret>

SMTP_HOST=
SMTP_PORT=
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM=
```

Use the staging project and Razorpay test keys with `APP_MODE=test`. Use the production project and Razorpay live keys with `APP_MODE=live`. Production mode requires `PUBLIC_ORIGIN` to use HTTPS. SMTP is optional; email notifications remain queued until SMTP is configured.

`UPLOADS_DIR` is no longer the production media store. The migration command reads a copied Hostinger upload directory from `--uploads-source`. A local `UPLOADS_DIR` can remain configured as a fallback while old images are being migrated.

## Prepare the schema

The app applies checksummed PostgreSQL migrations at startup. You can also apply them directly from the project root:

```powershell
npm ci
npm run db:migrate
```

The command uses `DATABASE_URL` and `DB_SCHEMA`. It does not seed sample products or overwrite merchant data. Migrations run under a PostgreSQL advisory lock and each migration uses a transaction. The data import ledger is migration `0005_data_import_ledger`.

## Export the Hostinger database and files

Keep the original Hostinger database and media untouched throughout migration.

1. In hPanel, open phpMyAdmin for the existing `u187266151_Products` database.
2. Export the **whole database** as SQL. Use inserts with explicit column lists. Do not export only the products table; orders, accounts, payment events, content, sessions, and settings also need to move.
3. In Hostinger File Manager, download a copy of the full directory configured as `UPLOADS_DIR`. Keep its folder structure and filenames unchanged.
4. Store the SQL export and copied upload directory outside the repository. Never put database exports or uploads in `public/` or commit them.
5. Keep a verified MySQL backup and an untouched backup of the upload directory for rollback.

The importer accepts phpMyAdmin `INSERT` statements with explicit columns, quoted strings, numbers, and `NULL`. It stops on unsupported SQL expressions, unknown application tables, invalid timestamps, or rows it cannot reconcile. Resolve those issues before cutover; the importer will not guess at or discard records.

## Dry-run the import

Point local `.env` at the **staging** Supabase project. Run migrations first so the target schema exists. Pass the SQL export and the copied uploads directory:

```powershell
npm run migration:mysql-to-supabase -- --dump="C:\migration\hostinger-export.sql" --uploads-source="C:\migration\uploads"
```

The command is read-only without `--apply`. It prints the source SHA-256, row counts by table, current target counts, target fingerprint, and image report. Review:

- `data.conflictRows` and `data.issues` must be zero before applying.
- `data.targetCounts` show current row totals. Compare them with source and import outcome counts; a target may already contain stable seed rows.
- `media.missingFiles`, `media.conflicts`, and `media.issues` must be empty.
- Review `media.orphanFiles`. These files are not referenced by the imported media metadata and will not be uploaded.
- Record the exact `database` and `targetFingerprint` values printed by the command.

The importer preserves primary keys and processes rows in foreign-key order. Each row and its ledger entry commit in one transaction. Re-running the same SQL export resumes completed rows. If a target row differs or a unique key points at a different record, the importer reports a conflict and does not overwrite it.

## Apply to staging

Use the exact database name and fingerprint from the dry-run report:

```powershell
npm run migration:mysql-to-supabase -- --dump="C:\migration\hostinger-export.sql" --uploads-source="C:\migration\uploads" --apply --expected-database="postgres" --expected-target="<dry-run-sha256>"
```

The importer first applies schema migrations, then imports data. It uploads image objects only after the data rows have no conflicts. For each image, it validates the file type and stored metadata, checks derivative SHA-256 values when available, uploads immutably, downloads the object again, and verifies the bytes. It also checks that the public object URL returns the expected image bytes before changing database URLs.

If the process stops, leave both source backups in place and run the same command again. The row ledger and immutable object keys make the import resumable. Fix conflicts in a reviewed source copy or target project; do not delete the ledger or edit an applied migration to bypass a mismatch.

## Staging acceptance

Before production cutover, verify the staging app against the imported records:

- Sign in to admin and customer accounts. Confirm password verification and session cookies.
- Check products, variants, prices, stock, featured selections, homepage content, policies, and settings.
- Check customer order history, guest order links, order snapshots, payment/refund states, and inventory movements.
- Check that old `/uploads/...` URLs redirect only to the matching object in the configured public bucket.
- Open storefront images from a clean browser session. Confirm the Storage bucket is public-read and every migrated URL loads.
- Test catalogue and content edits, admin upload/delete, carts, checkout quote, newsletter opt-in/unsubscribe, and job processing.
- Use Razorpay test keys for successful, failed, duplicate, delayed, and reordered payment events. Do not use a live payment during staging.
- Test a second interrupted import and confirm it resumes without changing existing target rows.

Keep staging access restricted. Customer and order exports contain private data. Do not use real Razorpay credentials in staging.

## Production cutover

The production import must use a final export taken after writes stop. Do not rely on a staging export as the final production data snapshot.

1. Back up the current Hostinger MySQL database and the complete `UPLOADS_DIR`. Confirm both backups can be read.
2. Announce a short maintenance window. Pause checkout and stop admin/customer writes on the current site.
3. Export the full MySQL database again and copy the final uploads directory. Keep the source site and its database available.
4. Point the local migration command at the **production** Supabase project. Run `npm run db:migrate`, then run a fresh dry-run against the final export and uploads copy.
5. Review the dry-run. Apply only when the target name and fingerprint match the production project and all data and media conflicts are resolved.
6. With local `.env` set to `APP_MODE=live`, use the exact confirmation flags below. `--confirm-cutover` is an additional safeguard; it does not pause writes for you.

```powershell
npm run migration:mysql-to-supabase -- --dump="C:\migration\final-hostinger-export.sql" --uploads-source="C:\migration\final-uploads" --apply --expected-database="postgres" --expected-target="<production-dry-run-sha256>" --confirm-cutover
```

7. Deploy the PostgreSQL release to Hostinger yourself. Set the production Supabase URL, Session Pooler URL, schema, server-only Storage key, Razorpay live keys, and current SMTP/job secrets in hPanel.
8. Check `/api/health`, admin sign-in, products, homepage content, legacy image redirects, and order records. Reconcile any Razorpay events received during the pause.
9. Reopen checkout only after payment reconciliation and database/media checks pass.

The CLI never deploys and does not create a ZIP. Create a deployment ZIP only when requested.

## Rollback

Do not delete the Hostinger MySQL database or its uploads backup after cutover. Keep them until the new site has passed the agreed observation period and backups have been verified.

If cutover fails, pause checkout. Restore the compatible Hostinger release and its MySQL connection. Reconcile Razorpay orders, captures, refunds, and webhooks that occurred after the final export before reopening checkout. Do not restore an old database snapshot over newer gateway activity without reconciling it first.

Supabase objects can remain in Storage during rollback. The prior Hostinger app continues to use its original MySQL rows and files; the migration does not modify either source.

## Current migration boundaries

- Supabase project creation, API keys, Storage bucket creation, hPanel environment variables, and deployment remain operator actions.
- The importer needs a full phpMyAdmin SQL export and a local copy of the Hostinger uploads directory. These files have not been available in this workspace, so no customer data or production images have been migrated yet.
- The migration code has unit coverage, but it still needs a real staging Supabase project to verify PostgreSQL credentials, permissions, public bucket settings, and a full import.
- Hostinger MySQL remote access is not used by the migration command. The command reads the export locally and writes through the Supabase PostgreSQL Session Pooler.
