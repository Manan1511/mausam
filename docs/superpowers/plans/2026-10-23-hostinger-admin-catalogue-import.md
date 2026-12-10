# Hostinger Admin Catalogue Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an authenticated, resumable admin workflow to stage reviewed product images, dry-run products, and apply draft products using the Hostinger app's own DB connection.

**Architecture:** Extend the existing admin router and Products tab. Stage only allow-listed SHA-256-reviewed images beneath hidden persistent `UPLOADS_DIR` storage. Persist minimal state bound to the signed-in admin and DB target fingerprint. Call the existing importer one product per request; keep its transaction, advisory lock, and ledger safeguards.

**Tech Stack:** React, TypeScript, Express 5, MySQL, Node filesystem APIs, Sharp, node:test.

**Spec:** `docs/superpowers/specs/2026-10-23-hostinger-admin-catalogue-import-design.md`

## Global constraints

- Preserve all current user changes in the dirty main checkout; only modify import/admin feature files.
- Never print, return, or bundle database credentials.
- Do not expose an endpoint to non-admins or accept arbitrary SQL, product definitions, or source paths.
- Dry-run must not write MySQL rows or product image derivatives.
- Apply requires a separate explicit user action, prior successful dry-run, exact DB name and same target fingerprint, and non-live mode.
- Keep product status draft, stock zero, and featured false through existing importer code.
- Do not connect to or mutate Hostinger from the coding session. The deployed app can later execute the import after the user reviews its dry run.

---

### Task 1: Import source/state helpers and tests

**Files:**
- Create: `server/catalogue/adminImport.ts`
- Create: `tests/catalogue-admin-import.test.ts`

- [x] Test image include-manifest allow-list, unsafe paths, exact SHA-256 verification, and target fingerprint binding.
- [x] Test persisted run state ownership/target validation and safe resume.
- [x] Implement hidden staging paths, strict state parsing, atomic state writes, and serialization for concurrent state changes.
- [x] Run focused tests and confirm dry-run helpers do not write product or media data.

### Task 2: Protected server endpoints

**Files:**
- Modify: `server/admin/routes.ts`
- Modify: `tests/server.test.ts` or create route-focused tests

- [x] Add authenticated manifest/status, run initialization, image staging, per-product dry-run, per-product apply, and completed-run cleanup endpoints.
- [x] Reuse admin-session, origin, and CSRF checks on every mutation.
- [x] Check that each source file path is an included manifest entry and its bytes match the reviewed hash before staging.
- [x] Tie state to current admin and configured target; refuse apply in live mode, without dry-run, on issues, or if database/target changes.
- [x] Invoke `runCatalogueImport` only with a server-defined single-product subset and the staged source directory.
- [x] Test unauthenticated/cross-origin/invalid-CSRF requests, unknown paths/hash mismatch, dry-run/apply gates, and retry safety.

### Task 3: Admin client and UI

**Files:**
- Modify: `src/admin/adminApi.ts`
- Create: `src/admin/CatalogueImportPanel.tsx`
- Modify: `src/admin/ProductsPanel.tsx` or `src/admin/AdminApp.tsx`
- Modify: `tests/admin-api.test.ts`
- Create: UI state tests if the existing test setup supports them

- [x] Add validated API methods; binary uploads must use `application/octet-stream` plus CSRF.
- [x] Add directory selection for the local `Products` folder and upload only server-reviewed include paths.
- [x] Show staged-image progress, one-product dry-run results, safe per-product issues, and resumable apply progress.
- [x] Require a separate confirmation to apply; never auto-apply after upload or dry-run.
- [x] After successful completion, offer cleanup of staged original source photos.
- [x] Verify mobile admin layout and screen-reader status/error announcements.

### Task 4: Verification and handoff

- [x] Run focused tests, `npm test`, `npm run lint`, `npm run build`, and `git diff --check`.
- [x] Confirm no secrets are added to diffs or command output; inspect only safe environment-key names if needed.
- [x] Do not run the Hostinger apply endpoint; give the user exact redeploy and admin dry-run/apply instructions.
- [x] Keep changes uncommitted if they cannot be isolated from the pre-existing mixed backend/catalogue work; do not push unrelated dirty changes.
