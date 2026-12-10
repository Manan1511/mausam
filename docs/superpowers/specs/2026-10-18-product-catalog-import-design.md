# Product Catalog and Image Import Design

## Intent

Load the supplied Mausam Artwork prices and correctly matched product photos into the Hostinger-backed commerce system as draft listings. Add the categories and image galleries needed to present them later, using the current visual language.

## Goals

- Import the priced products described in `Products/Product_Catalogue.docx` as unpublished drafts.
- Match images only when the folder and sample photos clearly identify the product; optimize imported JPEGs to WebP and save them under the persistent upload directory. MySQL stores image metadata and references, not image bytes.
- Add `diffusers` and `home-decor` alongside the existing `candles` and `bouquets` categories in admin and storefront flows.
- Support multiple product images in the database, admin editor, and accessible storefront gallery.
- Make the importer repeatable and interruption-safe. It must not overwrite products, media, prices, stock, or other merchant edits on rerun.
- Preserve the original source folder and all pre-existing products. The last database check found 16 sample drafts; capture a fresh baseline before applying the import.

## Non-goals and safety boundaries

- Do not publish products, feature them, infer positive stock, or change `APP_MODE`. New variants start with zero inventory.
- Do not import the Reed Diffuser or the unnamed special-offer item: the former has no confirmed prices and its folder contains duplicate Bvlgari candle images; the latter has no product identity.
- Do not infer prices for the Reed Diffuser or create product descriptions, materials, dimensions, or claims that the catalogue does not provide.
- Do not alter the client-facing visual design beyond category navigation and a restrained image-gallery affordance.
- Do not delete or rewrite source images, existing media, or existing products.

## Confirmed decisions

- Bvlgari Serpentine Candles: ₹499 is the set of 2; the catalogue's set of 3 remains ₹699.
- Floral Fragrance Diffusers: use the confirmed ₹2,499 each from the folder label.
- Use the recommended four categories: Candles, Bouquets, Diffusers, and Home Décor.
- Use the conservative recommendation: import priced items as drafts, only use confidently matched photos, and leave products with insufficient details out.
- No stock quantities were supplied; each imported variant starts at zero stock.

## Import manifest

Prices below are rupees from the supplied catalogue. The importer converts them to integer paise. Products without a confidently matched folder are still draft records with no image, so an administrator can complete their merchandising later.

| Category | Product | Draft variants and prices |
|---|---|---|
| Bouquets | Baby Shower Gift Bouquet | Standard ₹2,699 |
| Bouquets | Blooming Roses Basket Bouquet | Standard ₹4,999 |
| Home Décor | Diwali Mithai Platter | Standard ₹1,499 |
| Home Décor | Push Thali Golden Urli | 4.5 in ₹699; 5.5 in ₹999 |
| Home Décor | Lotus Bloom Urli | 4.5 in ₹699 |
| Home Décor | Marigold Urli | Standard ₹699 |
| Home Décor | Wooden Jar Polar Theme Urli | 4 in ₹899 |
| Home Décor | Gold Bar Wooden Urli Candles | Standard ₹899 |
| Home Décor | Kamal Talai Big Lotus Urli | 6 in ₹1,799 |
| Candles | Bell Jar Candle | Wild flora with citrus notes, ₹2,999 |
| Candles | Round Lotus Candle | Standard ₹1,199 |
| Candles | Boat-Shape Orchid Candle | Standard ₹1,199 |
| Candles | Bvlgari Serpentine Candles | Set of 2 ₹499; set of 3 ₹699 |
| Candles | Mini Votive Glass Jar Candles | Set of 4 ₹999 |
| Candles | Mini Lotus Jars | Standard ₹299 |
| Candles | Venus Candle | Standard ₹899; catalogue detail: blindfolded lady with metallic gold paint |
| Candles | Vase Candle | Standard ₹799; internal identification note: behind the blindfolded lady |
| Candles | Taper Candles | Set of 6, cherry red ₹1,099 |
| Candles | Cake Candle | Round ₹1,450; heart-shaped ₹1,450 |
| Candles | Blue Orchid Blossom Candle | Standard ₹899; catalogue detail: golden-touch glass jar |
| Candles | Wine Jar Collection | Set ₹2,500; single bigger ₹1,600; single small ₹1,000 |
| Diffusers | Car Diffuser | 10 ml; Lemon Cello, Europe Trip, Eucalyptus with Mint, Cypress Sea; each ₹299 |
| Diffusers | Bathroom Diffuser | 50 ml ₹899 and 100 ml ₹1,299 for each of the four listed fragrances |
| Diffusers | Floral Fragrance Diffuser | Standard ₹2,499 |

This is 24 products and 39 variants. Round Lotus and Boat-Shape Orchid remain separate draft products; Cake Candle uses shape variants. Wine Jar Collection uses the three purchase options listed, without assuming how many jars the set contains. Record these grouping choices in the manifest so reruns do not regroup products.

Use `Size`, `Set`, `Shape`, and `Fragrance` options where the table supplies them. Both diffuser products retain their size as an option: all four Car Diffuser variants have `Size=10 ml`; Bathroom Diffuser has two sizes crossed with four fragrances. Floral Fragrance Diffuser has no inferred size or fragrance. Prices must be literal integer paise in the manifest; for example, ₹499 becomes `49900`.

Keep supplied names and factual details. Put Bell Jar Candle's “Wild flora with citrus notes” in scent notes, and retain the Venus Candle and Blue Orchid Blossom Candle descriptions. “Behind the blindfolded lady” identifies the Vase Candle in a photograph; keep it in the internal import report, not in customer-facing copy. Leave descriptions blank where no product description is supplied.

For Car Diffuser and Bathroom Diffuser, retain the source text for the four fragrances in their descriptions: Lemon Cello, Europe Trip, Eucalyptus with Mint, and Cypress Sea. The catalogue's notes include bergamot/mandarin and a musk/wood base for Lemon Cello, white jasmine/black vanilla and the ZARA/H&M comparison for Europe Trip, the two herbs for Eucalyptus with Mint, and aquatic/woody notes for Cypress Sea. This sentence summarizes the notes; the importer must copy the source wording rather than label this summary as a quotation. Apply the source's 25–30 day weather-dependent longevity note to these two products only. It is not confirmed for Floral Fragrance Diffuser or the excluded Reed Diffuser.

## Image matching and loading

The seven candidate folders are Baby Shower Gift Bouquet (6 images), Bell Jar Candle (4), Blooming Roses Basket Bouquet (5), Bvlgari Serpentine Candles (26), Car Diffusers (3), Floral Fragrance Diffusers (6), and Push Thali Urli (13). Their 63 images are candidates for import, not a promise that every photo belongs in a product gallery. The source contains 89 JPEG files and 63 unique SHA-256 hashes; the Reed Diffuser folder repeats the 26 Bvlgari files. The Round Lotus/Boat-Shape Orchid folder is empty.

Before applying the import, inspect every candidate photo, not only one sample per folder. Record its source filename, SHA-256, product mapping, gallery order, and disposition in a reviewed manifest. Omit unrelated, unclear, corrupt, or exactly repeated images and report the reason. Keep related alternate views; do not automatically remove similar photos. Choose a clear cover image for each matched product. Product-level galleries do not imply that a particular photo shows every size, scent, or set variant.

Extend the existing Sharp validation path for these product images. Produce a canonical WebP fitting within 1600×1600, a card version within 640×640, and a thumbnail within 160×160, all with preserved aspect ratio and no enlargement. Use WebP quality 82, apply EXIF orientation, and strip source metadata. Reuse one file when a smaller source would produce identical output dimensions. Record actual output widths, heights, byte sizes, and hashes. Assess the real combined output size and appearance; do not promise a percentage saving before measuring.

Use actual image widths in `srcSet` descriptors and appropriate `sizes` for the existing one-, two-, and four-column grid. Set image dimensions to reserve layout space. Load only card images in the grid; fetch the large active image when the gallery opens. A dialog must not eagerly load all 26 large Bvlgari images. Use thumbnails, accessible next/previous controls, a close button, Escape handling, focus containment/return, and mobile scrolling that keeps controls reachable. Single-image and missing-image products need useful fallback states. Bundled artwork remains supported.

Store optimized files under persistent `UPLOADS_DIR`; store metadata and links in MySQL. These image URLs are publicly served assets even while a product is a draft. Draft status prevents publication of product listings; it does not provide private image storage.

## Persistence, admin, and storefront behavior

- Append an additive `0004` migration for ordered product images, image derivatives, and a catalogue-import ledger. Do not edit the source or checksums of migrations `0001`–`0003`. Every DDL step must resume safely after interruption. Existing single-image products use their current cover as a read fallback; no rewrite of sample product rows is needed.
- Store gallery position with unique product/media and product/position constraints. Use a foreign key that restricts deletion of referenced media. Store derivative URL/key, dimensions, bytes, and hash against its media ID. Keep the existing product cover fields as the first gallery image for current catalog/cart/order consumers; save gallery order and cover fields together in one transaction.
- Accept up to 40 unique images per product. The admin editor must add, remove, reorder, choose a cover, and edit product-image alt text. Omitted gallery data preserves existing links; an explicit empty gallery clears the gallery and cover. Legacy cover changes must update the primary link consistently, retaining remaining images, or clear all links when the cover is explicitly cleared. Reject conflicting legacy cover and explicit gallery values.
- Protect media used by gallery links, existing cover fields, page content, or `order_items.image_url`. Remove derivative files through the same storage service as canonical files, with logged cleanup failures. The current deletion route only removes UUID-named canonical files; adding new file naming without updating this route would leak files. Verify product-save/media-delete races as well as ordinary delete checks.
- Extend the shared category types, both server and client response validation, admin selector, shop tabs, and exact hash routing for `#shop/diffusers` and `#shop/home-decor`. `src/App.tsx` currently recognizes only candles and bouquets. Preserve existing links, preview products, homepage composition, and mobile variant selection. Do not expand the homepage's two collection panels as a side effect of expanding a TypeScript category union.
- Fetch gallery metadata in a batch for each catalog page. Do not join images directly into the variant rows and multiply variants or prices. New API image fields are additive; existing single-cover responses and bundled preview products still render.
- Draft-only products are visible in admin but not the public/test/live catalog. The current preview mode continues using its established preview catalog behavior.

## Import command and recovery

1. Provide a default read-only dry run that validates the source manifest, candidate images, target database identity, schema state, and uploads location. It writes no database rows, migrations, or image files. Load configuration and database helpers directly; importing `server/index.ts` would also start migrations, seeds, jobs, and admin bootstrap.
2. Apply through an explicit `--apply --expected-database=<name> --expected-target=<sha256>` command against the already-authorized development database. Require the actual database name and a SHA-256 fingerprint of the configured host/port/schema to match the same reviewed dry run. Refuse live mode for this first import. `APP_MODE=preview` alone does not establish that the configured database is nonproduction; inspect the actual target and deployment context because a fingerprint binds a confirmation but does not classify an endpoint as development. Keep credentials out of output. Capture the current product/variant baseline and a recoverable database backup before the first write.
3. Use a fixed import namespace plus stable item keys independent of folder location and editable product handles. Store each item's manifest checksum, source-image hashes, pipeline version, and product ID in the import ledger. Serialize import runs with a database advisory lock on a dedicated connection; unique ledger keys are the final duplicate barrier. Abort before writing if the lock is unavailable.
4. Optimize files before opening each product transaction. Derive immutable file identities from source content and pipeline version. Keep canonical filenames UUID-compatible, and track derivative filenames explicitly. Use exclusive creation and complete temporary-file writes before exposing final files. Validate every path stays inside `UPLOADS_DIR`; never overwrite a mismatching existing file.
5. Create that product, all its variants, media metadata, derivative metadata, ordered gallery links, a command-origin audit entry, and its completed ledger row in one transaction. Set `status=draft`, `featured=false`, `published_at=NULL`, and all stock to zero. A filename or product-handle collision must never update the existing owner's row. Use a stable catalogue suffix for occupied handles; report the final handle and fail that item if the fallback is also occupied.
6. A rerun skips completed ledger items and preserves merchant edits, including changed titles, prices, images, handles, or status. Changed source checksums are reported as conflicts for an explicit later update, not silently reimported. A missing imported file may be regenerated only when its source, pipeline, and expected output hash match; a changed existing file is a conflict.
7. If a database commit returns an uncertain result, reconnect and inspect the ledger before retrying. Do not delete media files on an ambiguous commit result. Completed files without committed metadata may be reused on rerun; report orphans for later scoped cleanup rather than deleting them during the import. A product failure rolls back its database changes; other completed products remain recorded.
8. Print created, already imported, changed-source, handle-collision, excluded-image/product, orphan-file, and failed-item summaries. Report total source bytes, output bytes including derivatives, and accepted gallery counts. Exit nonzero for unresolved failures or conflicts. A deliberate exclusion with a documented reason is not an import failure.

## Implementation order

1. Finalize the source manifest and full photo audit. Verify all 24 product definitions, 39 option combinations, confirmed prices, and explicit exclusions before any import writes.
2. Add the schema, gallery/derivative contracts, and storage service. Update product validation and persistence, media deletion, admin responses, and catalog serialization together; retain single-image compatibility.
3. Add the admin gallery editor and storefront gallery, responsive images, and four-category routing. Verify these using local fixtures so publishing or changing application mode is unnecessary.
4. Add the dry-run/apply command, transaction ledger, locking, audit records, and recovery behavior. Prove these on a disposable test database before importing the configured development database.
5. Run the authorized development import, verify its results against the captured baseline, and update the runbook with the command, report, storage paths, and any exclusions. Keep commits scoped to this feature and follow the standing commit/push instruction; the checkout already contains unrelated Hostinger work.

Primary integration points are `server/db/schema.ts`, `server/media/imageProcessing.ts`, `server/admin/productValidation.ts`, `server/admin/productService.ts`, `server/admin/routes.ts`, `server/storefront/service.ts`, `src/types/commerce.ts`, `src/data.ts`, `src/admin/adminTypes.ts`, `src/admin/adminApi.ts`, `src/admin/ProductsPanel.tsx`, `src/App.tsx`, and `src/components/ShopPage.tsx`. Keep the source manifest, importer, storage helpers, and gallery component in focused new modules rather than placing the full import in existing route files.

## Verification

- Unit tests cover manifest prices-to-paise, category mapping, option combinations, image-folder matching, exact duplicate handling, deterministic keys, and rerun behavior.
- Service/API tests cover gallery ordering, primary-image consistency, omitted versus empty gallery updates, invalid/duplicate/over-limit image IDs, media-delete protection including order snapshots, concurrent save/delete, and draft visibility. Test that gallery counts do not multiply variants or distort price ranges.
- Image tests cover EXIF orientation, invalid input, no enlargement, each derivative's actual dimensions, deterministic identity, matching-file reuse, missing-file repair, and differing-file conflicts. Check representative optimized photos visually, including candle texture and metallic detail.
- Use an isolated disposable MySQL database for integration tests, never the configured merchant database. Exercise migration interruption/resume, two simultaneous import runs, restart before and after product commit, lost commit acknowledgment, source changes on rerun, filename/handle collisions, and one failed item followed by a successful retry. Assert the dry run makes no database or filesystem changes.
- For the actual development import, expect 24 new draft products and 39 zero-stock variants on a fresh run. Handle collisions must be resolved by the documented suffix or reported as failures; they must not silently reduce the target. Compare pre-existing products and variants with the captured baseline, not only row counts. Verify each accepted gallery link, derivative, MIME type, dimensions, and HTTP image URL. Report the final accepted image count after the full visual audit; 63 is the candidate maximum.
- Run the full test suite, lint, and production build (which already runs typecheck). Report skipped MySQL tests separately; a skipped test is not evidence for the database behavior. Inspect desktop and 360 px mobile admin/shop/gallery states, keyboard and Escape behavior, category deep links, existing mobile variant selection, and browser requests confirming that unopened galleries do not download large images.
- Verify the configured upload location survives restart and document how those files and metadata will be transferred/backed up together for Hostinger deployment. A local import alone does not place files on the Hostinger application server.

## Review findings incorporated

- The source audit confirms 89 JPEG files and 63 unique hashes, but sample photo checks do not approve all 63 candidates for display.
- The existing optimizer produces one WebP up to 2400 px; responsive card and thumbnail files require additional implementation and metadata.
- Preview mode controls application behavior, not whether database credentials point at development or production.
- Existing media deletion only checks product covers/page content and only removes UUID canonical files. Galleries, order snapshots, and derivatives need explicit protection and cleanup.
- Existing category parsing and client validation are restricted to two categories; changing the admin selector alone would leave navigation and API parsing broken.
- A ledger row, all product changes, and metadata must commit together. File writes cannot join a MySQL transaction, so reruns and uncertain commit outcomes need the recovery rules above.

## Builder decisions

- Category assignments for products that do not have an obvious type (for example, the Diwali Mithai Platter) are implementation defaults and remain editable by the merchant.
- Use only source-confirmed descriptions and fragrance labels. Keep catalogue/photo identification notes internal and preserve uncertainty about which range a claim covers.
- The exact gallery-dialog interaction and layout follow the existing component patterns and accessibility conventions; no redesign is intended.
