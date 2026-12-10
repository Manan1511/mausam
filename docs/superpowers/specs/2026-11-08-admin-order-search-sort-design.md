# Admin Order Search, Filters, and Sorting

## Intent

Make the admin Orders screen useful for finding and prioritizing any order in the store, including orders beyond the currently loaded page.

## Current behavior

- The screen offers one fulfilment-status dropdown.
- The API returns up to 50 orders per request and exposes a cursor for loading the next page.
- Results are always ordered newest first.
- Search, payment-status filters, refund-status filters, and sort choices are not available.

## Design

### Search and filters

- Add a search field for order number, customer email, or phone number. Trim whitespace; ignore letter case for order number and email matching. Keep the search server-side so it covers all orders, not only the loaded page.
- Keep fulfilment filtering and add payment-status and refund-status filters. Each filter includes an “All” option. Use the status values already stored by checkout and refund reconciliation; do not create new order states.
- Add a clear-filters action that resets the search and all filters.
- On narrow screens, controls wrap into a readable, touch-friendly layout instead of forcing a wide toolbar.

### Sorting

- Provide four explicit sort choices: newest first (default), oldest first, highest total, and lowest total.
- Use deterministic secondary ordering so records with equal dates or totals do not jump between pages. Date sorts use order ID as the tie-breaker; total sorts use creation time and order ID.
- Keep the existing 50-order page size and “Load more” behavior. Search, filters, or sort changes reset the page cursor and replace the list from the first page.

### API and data handling

- Extend the existing admin orders endpoint with optional query parameters for search, payment status, refund status, and sort. Existing `after` and `fulfillment` parameters continue to work.
- Perform search, filtering, sorting, and pagination in the server query before fetching order items and refunds.
- Parameterize user-supplied search and status values. Accept only known status values and a fixed sort allowlist; never interpolate user-provided SQL identifiers or ordering clauses.
- Preserve the existing admin authentication and response shape. Do not expose additional customer data or add order-count totals.
- Do not change order records, payment/fulfilment actions, inventory behavior, or refund behavior. This feature is read-only.

### States and interaction

- Show a helpful empty state when no orders match, with a one-action way to clear the current criteria.
- Keep loading and API error messages visible and specific to order-list retrieval.
- Preserve the current order cards and all fulfillment/refund controls. A list refresh after a mutation uses the current search, filters, and sort, returning to its first page if needed.
- Label controls accessibly and retain keyboard operation.

## Scope boundary

This change is for finding and ordering the admin order list. It does not add saved views, bulk actions, exports, date-range filters, order-count badges, or new order statuses. Those can be designed later if the order volume calls for them.

## Acceptance criteria

- An admin can find an order by order number, email, or phone regardless of which 50-order page contains it.
- Fulfilment, payment, and refund filters can be combined with search and sorting.
- The four sort modes are stable and apply across pages.
- Changing criteria starts from the first page; loading more appends the next page for the same criteria.
- Invalid status or sort parameters cannot alter query structure, and existing order data/actions remain unchanged.
