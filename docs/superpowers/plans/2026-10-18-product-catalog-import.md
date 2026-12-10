# Product Catalog Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add category and gallery support, import the verified 24-product/39-variant Mausam catalog as drafts, and store optimized photos in persistent uploads.

**Architecture:** Keep product/gallery metadata in MySQL and immutable WebP files in `UPLOADS_DIR`. Add an additive migration, extend existing product services and UI contracts, and use a dry-run-first importer with a per-product transaction and durable import ledger.

**Tech Stack:** React, TypeScript, Express 5, MySQL/InnoDB, mysql2, Sharp, node:test, Vite.

**Spec:** `docs/superpowers/specs/2026-10-18-product-catalog-import-design.md`

## Global Constraints

- Every imported product is `draft`, not featured, unpublished, and has zero stock.
- Never update a product or file that is not owned by this import ledger.
- The Reed Diffuser and unnamed offer remain excluded; candidate photos require individual review.
- Keep `0001`–`0003` migration source and checksums unchanged; add a resumable `0004`.
- Preserve existing one-image APIs, bundled preview art, order image snapshots, and current visual design.
- The import dry run must write nothing. Applying requires `--apply`, a matching `--expected-database`, and the same-run `--expected-target` fingerprint for configured host/port/schema.
- Run MySQL integration checks only against a disposable database. Do not print credentials.
- Work on the already-approved current `main` checkout, preserve unrelated changes, and stage only files from this feature.

## Review Focus

- A dry run accidentally writes migrations, seed rows, or files → test file and database state before/after dry run.
- A crash or ambiguous commit creates duplicate products or deletes a file whose database commit succeeded → test rerun after pre-commit stop and unknown commit acknowledgment.
- Gallery joins multiply product variants or price totals → test variant count and min/max prices with multiple images.
- A product/order/page still references deleted media → test every reference type and concurrent delete/save behavior.
- Source photo or manifest changes silently replace merchant edits → test changed source and modified product fields on rerun.

---

### Task 1: Catalog manifest and photo review

**Files:**
- Create: `server/catalogue/manifest.ts`
- Create: `server/catalogue/imageManifest.ts`
- Test: `tests/catalogue-manifest.test.ts`

**Interfaces:**
- `catalogueManifest`: typed list of 24 stable source keys, categories, source titles, source-confirmed descriptions, and 39 variants with integer paise and explicit option values.
- `reviewedImageManifest`: product source key, relative source path, alt text, ordered position, and image disposition for each accepted file.

- [x] Add failing tests for 24 products, 39 variants, confirmed Bvlgari set prices, all diffuser size/scent combinations, zero-stock defaults, exclusions, and exact integer-paise source-price mappings.
- [x] Run `node --import tsx --test tests/catalogue-manifest.test.ts`; confirm the new manifest tests fail because the module is absent.
- [x] Inventory all candidate images, create temporary contact sheets without changing originals, and inspect every candidate. Record accepted order/cover and excluded files with reasons; verify duplicate SHA-256 groups.
- [x] Implement the typed manifest and reviewed image map from the verified catalogue and source photos. Keep photo-identification notes internal.
- [x] Run `node --import tsx --test tests/catalogue-manifest.test.ts` and the source-image audit; confirm 24/39 and no unresolved image dispositions.

### Task 2: Additive schema and media derivative storage

**Files:**
- Modify: `server/db/schema.ts`
- Create: `server/catalogue/imageStorage.ts`
- Modify: `server/media/imageProcessing.ts`
- Test: `tests/migrations.test.ts`
- Test: `tests/media.test.ts`
- Create: `tests/catalogue-image-storage.test.ts`

**Interfaces:**
- Migration `0004_product_image_galleries_and_catalogue_imports` creates `product_images`, `media_derivatives`, and `catalogue_imports` with deterministic uniqueness and protective foreign keys.
- `optimizeProductImage(input: Buffer): Promise<ProductImageDerivatives>` returns canonical/card/thumbnail WebP buffers with actual metadata and content hashes.
- `writeImmutableUpload(root, key, buffer): Promise<void>` validates containment and uses exclusive, atomic file creation without replacing a conflicting file.

- [x] Add failing migration tests for additive table definitions and safe resume after each DDL statement.
- [x] Add failing image tests for content validation, EXIF rotation, max boxes, no enlargement, actual width/hash metadata, and immutable file collision behavior.
- [x] Run the focused tests and observe the expected failures.
- [x] Implement migration `0004` without modifying prior migration sources. Do not rewrite existing products; read the existing cover as the gallery fallback.
- [x] Implement deterministic WebP derivatives and atomic writes below `UPLOADS_DIR`; store derivative metadata and make failed file cleanup recoverable.
- [x] Run migration/image tests, including disposable MySQL interruption/resume tests when `TEST_DATABASE_URL` is available. (No disposable test database is configured; MySQL integration was not run.)

### Task 3: Category and gallery persistence contracts

**Files:**
- Modify: `src/types/commerce.ts`
- Modify: `server/admin/productValidation.ts`
- Modify: `server/admin/productService.ts`
- Modify: `server/storefront/service.ts`
- Modify: `server/admin/routes.ts`
- Test: `tests/product-validation.test.ts`
- Create: `tests/product-gallery.test.ts`
- Test: `tests/media.test.ts`

**Interfaces:**
- `StoreProductCategory = 'candles' | 'bouquets' | 'diffusers' | 'home-decor'`.
- `StoreProduct.images: StorefrontImage[]`, with `id`, `url`, `altText`, `width`, `height`, `srcSet`, and `position`; `image` remains the primary cover.
- Admin gallery writes accept up to 40 unique media IDs in display order; omission preserves current gallery and an explicit empty list clears it.

- [ ] Add failing tests for accepted/rejected categories, duplicate/invalid/over-limit image IDs, explicit clear versus omission, primary-cover synchronization, and draft visibility.
- [ ] Add failing tests proving list catalog queries retain correct variants/prices and return ordered gallery metadata without row multiplication.
- [ ] Run the focused tests and observe the expected failures.
- [ ] Implement category validation and atomic gallery/cover persistence in product transactions. Keep existing cover-only payloads compatible.
- [ ] Batch-load gallery and derivative metadata after product/variant selection; use existing cover rows as a legacy fallback.
- [ ] Extend media-delete checks to galleries, covers, page content, and order-item URL snapshots; delete canonical and derivative files through the storage service, logging cleanup failures.
- [ ] Run focused service/API tests, including save/delete ordering and gallery-to-price consistency.

### Task 4: Admin product gallery and category editor

**Files:**
- Modify: `src/admin/adminTypes.ts`
- Modify: `src/admin/adminApi.ts`
- Modify: `src/admin/ProductsPanel.tsx`
- Modify: `src/admin/MediaPicker.tsx` only if its existing selection API cannot support the gallery safely
- Create: `src/admin/productGalleryDraft.ts`
- Test: `tests/admin-product-gallery.test.ts`

**Interfaces:**
- Admin product detail returns the ordered gallery plus existing cover fields.
- Product editor can add, remove, reorder, select the cover, and edit per-image alt text; it supports the four categories without changing unrelated product fields.

- [ ] Add failing pure-function tests for response parsing and gallery draft operations: reorder, remove, choose cover, empty gallery, and maximum count.
- [ ] Run `node --import tsx --test tests/admin-product-gallery.test.ts` and observe the expected failures.
- [ ] Implement the gallery controls using the existing admin media library and styling; ensure saving a product preserves gallery order and variant inventory.
- [ ] Run the focused admin test and desktop/mobile layout checks at 360 px.

### Task 5: Storefront category routes and accessible image gallery

**Files:**
- Modify: `src/data.ts`
- Modify: `src/App.tsx`
- Modify: `src/components/ShopPage.tsx`
- Create: `src/components/ProductGalleryDialog.tsx`
- Create: `src/components/productGallery.ts`
- Modify: preview product mappers as required to supply a one-image gallery fallback
- Test: `tests/product-gallery-ui.test.ts`

**Interfaces:**
- Shop routes recognize `#shop/diffusers` and `#shop/home-decor`; existing shop URLs remain valid.
- Product cards display one responsive primary image; gallery dialog loads the active full image and small thumbnails on demand.

- [ ] Add failing pure-function tests for category hash routing, responsive image-source selection, and single/missing-image fallback. Verify Escape, focus, and previous/next interactions in the browser.
- [ ] Run `node --import tsx --test tests/product-gallery-ui.test.ts` and observe the expected failures.
- [ ] Implement four category tabs and a keyboard-accessible gallery dialog with focus handling, mobile reachability, real `srcSet` widths, and reserved image dimensions.
- [ ] Verify desktop and 360 px mobile behavior; confirm unopened galleries do not download large images and existing variant picker behavior remains intact.

### Task 6: Resumable catalog importer and guarded CLI

**Files:**
- Create: `server/catalogue/importer.ts`
- Create: `server/commands/import-catalogue.ts`
- Modify: `package.json`
- Create: `tests/catalogue-importer.test.ts`
- Create or modify: `HOSTINGER+ADMIN.md` with catalog import and upload transfer instructions

**Interfaces:**
- `runCatalogueImport({ pool, uploadsDir, sourceDir, apply, expectedDatabase? }): Promise<ImportReport>`.
- Default CLI is read-only. Apply requires `--apply`, an exact `--expected-database=<configured DB_NAME>` match, and the same-run `--expected-target=<targetFingerprint>` match for configured database host/port/schema; it refuses live mode and obtains an advisory lock.

- [x] Add failing tests for dry-run no-write behavior, database-name refusal, advisory lock contention, deterministic handles, transaction rollback, ledger idempotency, changed-source conflict, uncertain commit recovery, and one failed product followed by a rerun.
- [x] Run importer tests and observe the expected failures.
- [x] Implement the command with direct config/pool/migration imports only; do not import `server/index.ts` or run sample seeding, workers, or admin bootstrap.
- [x] Write files before the per-product transaction using deterministic source/pipeline hashes; atomically commit product, variants, media/derivative rows, gallery order, audit event, and ledger record.
- [x] Preserve merchant edits on rerun. Report orphan files; never delete files after an ambiguous commit. Fail nonzero for unresolved conflicts or write failures.
- [x] Run all focused importer tests against a disposable database or deterministic test doubles; verify no credentials appear in reports.

### Task 7: Development database dry run and import

**Files:**
- No product-code changes unless a verification finding requires a test-first fix.

- [x] Run the CLI dry run and confirm no file, migration, or database changes. Read the configured host/name privately; print only a safe target summary.
- [x] Confirm the target matches the authorized development database and does not run in live mode. Capture product/variant IDs and the affected-handle baseline so post-import verification can detect changes to existing records.
- [x] Apply using explicit `--apply --expected-database=<verified name>`.
- [x] Query only the affected product keys and the pre-import baseline. Confirm 24 new drafts, 39 zero-stock variants, no featured/published records, image/gallery counts matching the reviewed manifest, and unchanged pre-existing products.
- [x] Verify WebP metadata and local HTTP responses for canonical/card/thumbnail images; record output bytes, accepted image count, and exclusions in the run report.
- [ ] Run `npm test`, `npm run lint`, and `npm run build`; inspect the final diff and stage only files in this plan.
- [ ] Commit one focused feature milestone, inspect `origin/main` divergence, and push `main` as required by the standing Mausam Artwork instruction. Do not stage or include the unrelated Hostinger changes already present in the checkout.

#### Review hardening and delivery status

- [x] Bind future apply commands to a safe SHA-256 fingerprint of the configured database host, port, and schema as well as the exact schema name. The fingerprint is a confirmation guard, not proof that a target is non-production.
- [x] When the stable base product handle is occupied, use the stable `-catalogue` suffix; fail only if both deterministic handles are occupied and report the final imported handle.
- [x] On a matching import ledger, verify all immutable derivative bytes. Dry runs report missing files without writing; apply restores only missing files with matching source/pipeline/output; modified files are conflicts and are never replaced.
- [x] Add regression tests for endpoint mismatch, occupied-handle fallback, missing-file dry-run/report and repair, and modified-file conflict.
- [ ] Commit/push is intentionally held: the checkout contains interleaved Hostinger backend changes, so a focused commit cannot currently be isolated without including unrelated work. Netlify status is not authenticated, so the required production-publishing lock also cannot be verified. Preserve the local work; resolve commit scope and verify the publishing lock before pushing.
- Deferred minor review note: reject a conflicting legacy cover plus explicit gallery instead of choosing the first gallery image; unrelated to this import's drafted catalog and not changed here.
