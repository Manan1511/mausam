# Hostinger Admin Catalogue Import Design

## Goal

Let the authenticated site administrator import the already-reviewed product catalogue through the deployed Express app, using the app's existing Hostinger MySQL pool. This bypasses the laptop's blocked remote-MySQL login without exposing database credentials or creating a public import endpoint.

## User flow

1. Open Admin → Products → Catalogue import.
2. Select the local `Products` folder. The browser sends only files in the reviewed include manifest; server-side SHA-256 checks reject changed or unreviewed files.
3. Run a read-only dry run for each product. Each request handles one product to stay below Hostinger's request timeout.
4. Explicitly apply the remaining products. Each product is applied in its own request through the existing idempotent importer. Products remain draft, unfeatured, and zero-stock.
5. Resume after refresh or a transient failure; clear staged source images after successful completion.

## Boundaries and safeguards

- Every endpoint is behind existing admin-session, same-origin, and CSRF verification.
- Browser payloads never include DB credentials or arbitrary SQL. Product and image definitions come only from the reviewed server manifest.
- Source images are staged under a hidden subdirectory of persistent `UPLOADS_DIR`, outside deployed app files; only manifest include paths and exact hashes are accepted.
- Import state is bound to the admin and SHA-256 fingerprint of configured DB host/port/name. Applying additionally requires the exact configured database name, non-live app mode, a clean dry-run for that product, and the same fingerprint.
- No import runs automatically on page load, startup, upload, or dry-run. Apply is a separate explicit admin action.
- Existing importer lock, transaction, immutable-file, ledger, and recovery behavior remain authoritative.
- The admin feature is intended for the initial one-time catalogue migration. Staged source photos are deleted after a completed import; the route remains admin-only until deliberately removed in a later change.

## Verification

Test manifest allow-list/hash validation, state target binding, admin/CSRF protection, no writes during dry-run, one-product apply gating, repeat/recovery behavior, and the admin API's binary upload headers. Run the complete project test, lint, typecheck/build, and diff checks. Do not apply against Hostinger until an administrator reviews the deployed dry-run summary.
