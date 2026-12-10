# Admin Order Search, Filters, and Sorting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let admins search, filter, and sort all orders on the server while preserving the existing order-card actions and pagination.

**Architecture:** Parse a typed order-list query, build its SQL from fixed status and sort allowlists, and apply criteria before the existing 50-row page query. Extend the existing admin API client and Orders panel to submit those criteria and restart from page one whenever they change.

**Tech Stack:** TypeScript, Express, React, PostgreSQL through the existing `Pool` adapter, Node.js built-in test runner.

**Spec:** `docs/superpowers/specs/2026-11-08-admin-order-search-sort-design.md`

## Global Constraints

- Keep the existing admin authentication and response shape.
- Keep the existing 50-order page size and `after` cursor.
- Use only status values already stored by checkout and refund reconciliation.
- Parameterize search and status values; use a fixed sort allowlist.
- Keep this feature read-only; do not change order records or payment, fulfilment, inventory, and refund behavior.
- Preserve existing order cards and actions.

## Review Focus

- Search input with `%`, `_`, or `\\` must be treated literally, not as a broad SQL wildcard.
- Search, fulfilment, payment, and refund filters must combine with AND semantics while search matches order number, email, or phone.
- Unknown status or sort values must be rejected without becoming SQL fragments.
- Equal timestamps or totals must keep stable ordering across pages.
- Applying or clearing criteria must reset pagination; a page cursor must continue using the same criteria.

---

### Task 1: Add typed server-side order query parsing and SQL

**Files:**
- Create: `server/admin/orderQuery.ts`
- Modify: `server/admin/operationsService.ts`
- Modify: `server/admin/routes.ts`
- Test: `tests/admin-order-query.test.ts`
- Test: `tests/admin-orders-route.test.ts`

**Interfaces:**
- Produces `AdminOrderListFilters` with `search: string`, `fulfillment: 'all' | 'unfulfilled' | 'processing' | 'shipped' | 'delivered' | 'cancelled' | 'exception'`, `payment: 'all' | 'pending' | 'failed' | 'paid' | 'partially_refunded' | 'refunded' | 'payment_exception' | 'paid_inventory_exception' | 'overpaid'`, `refund: 'all' | 'none' | 'processing' | 'failed' | 'partially_refunded' | 'refunded' | 'exception'`, and `sort: 'newest' | 'oldest' | 'total_high' | 'total_low'` fields, plus `parseAdminOrderListQuery(input: unknown): AdminOrderListQuery`. Invalid input throws `InvalidOrderListQueryError`.
- Produces `buildAdminOrderSelectQuery(query: AdminOrderListQuery): { sql: string; values: unknown[] }`.
- `listAdminOrders(pool, query)` uses the parsed query and returns the existing `{ orders, pageInfo }` response.

- [ ] **Step 1: Write focused tests for query parsing and SQL construction**

Cover: default newest sort; all four sort allowlist values and tie-breakers; trimmed case-insensitive order/email search; phone-digit matching; literal escaping of `%`, `_`, and `\\`; combined filters; oversized search and invalid filter/sort rejection; and unchanged 50-row cursor limit.

- [ ] **Step 2: Run the focused tests and confirm they fail**

Run: `node --import tsx --test tests/admin-order-query.test.ts`
Expected: FAIL because the query parser and builder do not exist yet.

- [ ] **Step 3: Implement the parser and SQL builder**

In `server/admin/orderQuery.ts`, define the existing fulfilment, payment, and refund status allowlists and sort keys `newest`, `oldest`, `total_high`, and `total_low`. Trim search and reject values over 120 characters. Reject unknown non-empty statuses or sort keys with `InvalidOrderListQueryError`. Build only fixed SQL fragments; bind search patterns and statuses as values. Escape SQL `LIKE` metacharacters for literal substring matching. Normalize a phone search to digits and compare against digits extracted from stored phone values. Add deterministic sort tie-breakers from the spec.

- [ ] **Step 4: Route the parsed criteria through the existing list service**

Change `listAdminOrders` to accept `AdminOrderListQuery`, apply `WHERE` and `ORDER BY` before `LIMIT/OFFSET`, and keep fetching items/refunds only for the selected page. In `server/admin/routes.ts`, pass `request.query` to the parser/service while retaining existing admin authentication.

- [ ] **Step 5: Add the authenticated route test and verify its failure**

Add `tests/admin-orders-route.test.ts` with a fake admin session/pool. Assert that invalid payment/sort values return HTTP 400 without running the order-list query.

Run: `node --import tsx --test tests/admin-orders-route.test.ts`
Expected: FAIL because the route currently maps invalid criteria to its generic 503 response.

- [ ] **Step 6: Map invalid list criteria to HTTP 400 and rerun focused tests**

In `server/admin/routes.ts`, return HTTP 400 only for `InvalidOrderListQueryError`; retain 503 for database failures.

Run: `node --import tsx --test tests/admin-order-query.test.ts tests/admin-orders-route.test.ts`
Expected: PASS for query parsing, safe SQL construction, combined filters, stable sorts, and the route's 400 response.

---

### Task 2: Extend the typed admin API client

**Files:**
- Modify: `src/admin/adminTypes.ts`
- Modify: `src/admin/adminApi.ts`
- Modify: `tests/admin-api.test.ts`

**Interfaces:**
- Consumes `AdminOrderListFilters` from Task 1's public query contract, mirrored as a client type in `src/admin/adminTypes.ts`.
- `adminApi.getOrders(after: string | null, filters: AdminOrderListFilters)` serializes all non-default criteria and parses the unchanged order response.

- [ ] **Step 1: Add API serialization tests**

Assert that search, fulfilment, payment, refund, sort, and `after` are URL-encoded and included together; default “all” filters and newest sort are omitted; existing order response validation remains unchanged.

- [ ] **Step 2: Run the focused API test and confirm it fails**

Run: `node --import tsx --test tests/admin-api.test.ts`
Expected: the current two-argument fulfilment-only API call does not serialize the new criteria.

- [ ] **Step 3: Implement typed query serialization**

Update `getOrders` to accept the filters object, append non-default parameters using `URLSearchParams`, and keep the existing 50-order response validation and `AdminOrder` parsing.

- [ ] **Step 4: Run the focused API test and confirm it passes**

Run: `node --import tsx --test tests/admin-api.test.ts`
Expected: PASS for combined query serialization and existing API behavior.

---

### Task 3: Add search, filters, and sorting controls to Orders

**Files:**
- Modify: `src/admin/OrdersPanel.tsx`
- Modify: `tests/admin-api.test.ts` only if a client contract adjustment is required.

**Interfaces:**
- Consumes `AdminOrderListFilters` and `adminApi.getOrders(after, filters)` from Task 2.
- Produces an Orders toolbar with search, fulfilment/payment/refund filters, sort selection, and one clear-filters action.

- [ ] **Step 1: Replace the single filter state with applied criteria**

Keep a draft search field separate from applied search. Submit search by Enter or the Search button. Apply dropdown changes immediately. Any criteria change calls `loadOrders(null, false, nextFilters)` so the list and cursor restart at the first page. “Load more” reuses the current applied criteria.

- [ ] **Step 2: Keep refreshes and mutations on the current criteria**

Update fulfilment and restock refreshes to reload the first page using current criteria. Add one clear-filters action that resets the draft and applied search, every status filter, and sort to newest first. Show the clear action in the no-results state.

- [ ] **Step 3: Make controls responsive and accessible**

Use labeled controls with keyboard-operable form submission and touch-friendly sizing. Let controls wrap on mobile. Keep loading, error, and empty states visible; do not change order-card actions.

- [ ] **Step 4: Review all spec acceptance criteria against the implementation**

Run the local admin screen and exercise a search/filter combination, load more, change criteria, and clear filters. Confirm each changed criterion starts at page one, load more retains the same criteria, and order cards/actions remain unchanged. Do not perform fulfillment, refund, or inventory mutations during this check.

---

### Task 4: Run the requested admin and build verification

**Files:**
- No additional files.

- [ ] **Step 1: Run the full project test suite**

Run: `npm test`
Expected: all tests pass; tests must use local fixtures/fakes and must not mutate the live database.

- [ ] **Step 2: Run the production build**

Run: `npm run build`
Expected: TypeScript checks, server compilation, and Vite build complete successfully.

- [ ] **Step 3: Inspect the final diff**

Run: `git diff --check` and review only the order-list feature files. Preserve all unrelated pre-existing working-tree changes.

- [ ] **Step 4: Commit and push the verified feature changes**

Stage only the spec, plan, and feature files for this work. Create one scoped commit and push that commit, following the standing push-after-commit instruction.
