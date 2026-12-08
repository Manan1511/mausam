# Storefront Frontend Redesign — Implementation Plan

**Source:** `Mausam Artwork redesign.pdf` (11 frames), plus the background colour override `#FAE9D7`.
**Scope:** the customer storefront only (`src/components`, `src/App.tsx`, `src/index.css`, `index.html`). The admin UI, Express API, Supabase schema and checkout logic stay as they are unless a step below says otherwise.
**Rule carried over from PRODUCT.md:** use Mausam's real products, photos and approved copy. The mock-ups contain placeholder people, offers, brand names and AI-styled photos. These are layout references, not content to ship (see §2).

---

## 1. Design system (do this first, everything else depends on it)

### 1.1 Colour tokens — `src/index.css` `@theme`

| Token | Value | Use |
|---|---|---|
| `--color-cream` (page background) | **`#FAE9D7`** (user override, replaces the PDF's pale blush) | `body`, all section backgrounds |
| `--color-surface` (new) | `#FDF4EA` | cards, review tiles, inputs, sticky header on scroll |
| `--color-ink` | `#3A1F17` (deep cocoa, from PDF headings) | headings, body text |
| `--color-maroon` (new) | `#5C1A1B` | primary buttons (“Discover More”, “Add to Cart”) |
| `--color-cocoa` (new) | `#4A2516` | footer band, contact banner, pill buttons |
| `--color-tan` (new) | `#B8957A` | announcement bar |
| `--color-gold` | `#C9962B` | review stars, small accents only |
| `--color-muted` | `#7A6253` | secondary text, captions |
| `--color-border` | `#E8D3BE` | hairlines, card outlines (retuned to sit on `#FAE9D7`) |

- Remove the leftover hard-coded colours (`#f7f5f1`, `#f2efea`, `#51543c`, `#758052`, `#273021`, `bg-white` cards). After this step, grepping for `#[0-9a-f]{6}` in `src/components` should only find intentional photo-overlay values.
- Check contrast: text in `ink` and `muted` on `#FAE9D7`, and white on `maroon`/`cocoa`/`tan`. The announcement bar's white-on-tan is borderline, so use `ink` text or darken the tan to pass AA 4.5:1.

### 1.2 Typography — `index.html` + `@theme`

- The PDF mixes several serifs. Standardise on **Cormorant Garamond** (already loaded) for display and product names, adding the **italic 400/500** weights for the script-like phrases (“Where every”, “Every Detail”, “Mausam Artwork” in “More from…”, review quotes).
- Body text stays **Jost**, which matches the PDF's small spaced caps such as “THE GIFTING ATELIER”.
- Add a `--font-display-italic` utility, or use `italic` on `font-serif`.
- Type scale: section titles `clamp(2rem, 4vw, 3.25rem)`, hero line `clamp(2.75rem, 7vw, 5.5rem)`, product names 17–18px serif, prices 15px. Don't use 10–11px text anywhere except the announcement bar.

### 1.3 Shape and controls

- Buttons:
  - **solid maroon**, `rounded-md` (PDF p2, p10)
  - **cocoa pill**, `rounded-full` (p5, p7, p11)
  - **light “DISCOVER”**, on photos (p1)
  - **text link with underline + arrow** (p4, p7)
- Build these as one `Button` component with `variant` props. Today every component repeats long button class strings.
- Card radius `rounded-xl` for photos and review cards (the PDF rounds images on p3, p8, p10, p11). Product grid photos on p9 are square-cornered, so keep that difference.
- Section heading pattern: optional small spaced caps label → serif title → optional italic subtitle flanked by short hairlines (p5, p6, p11). Build it once as `SectionHeading`.

**Verify:** `npm run build`. Visual check of the current homepage after the token swap alone, before any layout changes.

---

## 2. Content decisions needed from the owner (blockers flagged per section)

| Mock-up content | Problem | Plan |
|---|---|---|
| Announcement “Free shipping above ₹2999 · Flat 10% off first order” | Not an approved offer | Keep the admin-managed announcement text and only restyle it. Ship this wording only if the owner confirms the offer is real. |
| Reviews: Ritika Sharma, Aditi Mehta, Karan Desai, Sanya Kapoor | Invented people | Section renders only from real entries in `src/content/homeProof.ts` (or admin later). Hidden until supplied. |
| “Candle Attire” logo/text (p5, p7) and “COCO ATELIER” label (p9) | Other brands' names left in the template | Replace with Mausam Artwork everywhere. |
| “Movements with Mausam” videos (p3, p4) | Need real video files | Owner supplies 3 short vertical MP4s plus a workshop video. Until then, show poster photos with no play controls. |
| “Design your candle workshop Surat” | Location claim | Use only if confirmed. |
| Candle sub-collections: Artisanal / Flower / Celebration / Taper / Cake (p8) | Catalogue has only `candles, bouquets, diffusers, home-decor`, with no sub-category field | See Phase 4 option. |
| Product names in mock-ups (Lotus Bloom Candle, etc.) | Placeholder | Use live catalogue names and prices. |
| Scent/Size options (p10) | Only valid if the product has those variants | Render whatever options the product's variants actually have. |
| Photos | Mock-ups use AI-styled images | Use real product photos. Landscape hero needs a real wide photo (≥2000px) from the owner. Until then, use the current 4-up banner. |

---

## 3. Phases and files

Each phase ends with `npm run build`, a browser check at 390px and 1440px, and an update zip if the owner wants to deploy that phase.

### Phase 1 — Shell: announcement bar, header, footer (PDF p1, p7)

- **`AnnouncementBar.tsx`:** tan band, centred, spaced caps. Keep admin `announcement.enabled/text`.
- **`Header.tsx`:** three-zone layout on all widths.
  - Hamburger on the left (opens existing nav drawer, which also holds desktop nav).
  - Centred stacked wordmark “MAUSAM / — ARTWORK —”.
  - Search and bag on the right.
  - Account moves into the drawer.
  - Decide with owner whether desktop keeps the inline nav row under the logo (Coco style) or goes hamburger-only (PDF).
- **Wordmark:** build it as text in Cormorant with letter-spacing, not as an image, so it stays crisp. Retire the round logo badge, or keep it as the favicon only.
- **`Footer.tsx`:** rebuild per p7.
  1. Rounded cocoa “We're Here to Help” banner with a photo on the right and a Contact Us pill button. The contact link is the existing WhatsApp/email from settings.
  2. Four-up service row with line icons: Handcrafted Candles, Candle Workshops, Custom Gifting, and Pan India Delivery. Include delivery **only if confirmed**.
  3. Brand / Get in touch / tagline strip.
  4. Cocoa link band with Shop · Discover · Help & Policies, using the existing policy routes.
  - Icons are inline SVG line icons in one small `icons.tsx`, not emoji.

### Phase 2 — Homepage (PDF p1–p6)

New `App.tsx` order:

1. **`Hero.tsx` (p1):** full-bleed photo with dark gradient scrim. Centred overlay text:
   - small spaced “MAUSAM ARTWORK” between hairlines
   - italic “Where every”
   - large caps “MAUSAM BLOOMS” with sparkle marks
   - a light “DISCOVER” button

   Text comes from admin `hero.eyebrow/title/body` so the owner can edit it. Image from admin `hero.image/mobileImage`, with the current banner as fallback. Use `object-cover` with a focal point, since this design is a cropped photo with an overlay. Mobile uses `mobileImage` (portrait) so the crop isn't harsh.
2. **`ProductOfferings.tsx` → “What do we offer” (p2):** serif title. Tab switcher “Candles / Bouquets” (`role="tablist"`, underline on active). It shows 4 live products from that category: rounded photo, centred serif name, no price. A maroon “Discover More” button links to `#shop/candles` or `#shop/bouquets`. Products come from the existing catalogue context. Featured products first, then the rest of the category.
3. **`Movements.tsx` (new, replaces `WorkshopBooking` collage) (p3):**
   - Title “Movements with Mausam” plus italic subtitle.
   - Three rounded 9:16 cards with caption below.
   - Each card is `<video preload="none" poster=… controls playsinline muted>` when a video file exists, otherwise poster image only.
   - Data lives in `src/content/homeProof.ts` (`movements: {title, poster, video?}[]`).
   - Mobile: horizontal snap scroll.
4. **`WorkshopBooking.tsx` → “Create Your Own Candle” (p4):** split 50/50.
   - Left: spaced label, serif title, paragraph, and an underlined “Explore our workshops →” link to `/workshops`.
   - Right: full-height workshop video or photo.
   - Keep the stats `<dl>` (workshops / participants / success rate) under the paragraph **only if** the owner supplies the numbers. The previous request still stands.
5. **`GiftingAtelier.tsx` (p5):** centred spaced label, title “Personalisation, in *Every Detail*”, two short paragraphs, and a cocoa pill CTA. Below it, a 5-step process row: arch-topped tiles with a number, a line icon, the title and a description, joined by dotted connectors. On mobile it becomes a vertical list. Steps come from admin `gifting.steps` (already exists), and icons map by index. Copy must be Mausam's, with no “Candle Attire”.
6. **`Testimonials.tsx` → Reviews (p6):**
   - Spaced “MAUSAM ARTWORK”, large serif “Reviews”, and the italic “Loved by our Customers” flanked by hairlines.
   - Rounded `surface` cards with gold stars, an italic serif quote, an initial avatar, the name and a “Verified Customer ✓” tag. Show that tag only when the entry is marked verified.
   - Carousel with arrows and dots: 4 cards per view on desktop, 1.2 on mobile. Reuse the scroll logic from `ClientReviews.tsx`.
   - Merge `ClientReviews` (corporate) into the same component with a source label, so there is one review system.
7. **Remove from homepage:** `OffersBanner` (announcement bar covers it), the `Bestsellers` rail (the “What do we offer” tabs replace it; confirm with owner), and the `Craftsmanship`/`Editorial` leftovers. Delete unused components and `BotanicalGraphics` once nothing imports them.

### Phase 3 — Shop / collection page (PDF p9)

- **`ShopPage.tsx`:**
  - Small spaced label “MAUSAM ARTWORK” and a large serif collection title (category name).
  - A toolbar row: “Filter: Availability ▾  Price ▾” on the left, “Sort by: Featured ▾  · N products” on the right.
  - The availability filter (in stock / sold out) and price ranges are client-side over the loaded products. No backend change.
  - Category tabs move into the header drawer and the homepage. Keep them as a compact row under the title on mobile.
- **`ProductTile.tsx` (shop variant):** square-cornered 4:5 photo, serif name, “From ₹x” price. 5 columns at ≥1280px, 3 at md, 2 on mobile.
- **Add to bag on the shop grid:** p9 has no Add-to-bag, but p11 has a round cart icon button. Use the **p11 tile** (name + price left, circular cart icon right) for both shop and recommendations, since the owner asked for add-to-cart on tiles. The icon button keeps `aria-label="Add {name} to bag"`. For multi-variant products it opens the product page instead of guessing a variant.

### Phase 4 — Candle collection grid (PDF p8) — needs a data decision

The p8 grid (rounded photo tiles with bold white serif titles: Artisanal, Flower, Celebration, Taper, Cake Candles) needs sub-collections the catalogue doesn't have. Options:

- **A (no backend change, recommended to start):** Repurpose the grid as **“Our Collections”** with the four real categories (Candles, Bouquets, Diffusers, Home Décor), in the same visual style (2×2, rounded, bold white titles). Replaces the current `ProductOfferings` big tiles.
- **B (full p8):** add a `collection` text field on products. This needs:
  - a Supabase migration
  - `server/admin/productValidation.ts` / `productService.ts`
  - the admin `ProductsPanel` field
  - `StoreProduct.collection`
  - a hash route `#shop/candles/taper`

  The owner then tags each candle. It's a separate backend task with its own plan and migration review.

### Phase 5 — Product page (PDF p10, p11)

- **`ProductPage.tsx`:**
  - Left: vertical thumbnail strip with the active one outlined, plus a large rounded main image. On mobile, thumbnails go under the image as a horizontal strip. Reuse `ProductGalleryDialog` for zoom.
  - Right: small “ALL PRODUCTS” breadcrumb label, serif title, price, “(Inclusive of all taxes)” **only if confirmed**, and a hairline.
  - Options: a dropdown for long option lists (Scent), pill buttons for short ones (Size). Driven by `variant.selectedOptions` grouped by option name, which replaces the single combined variant `<select>` in `ProductVariantPicker.tsx`.
  - Quantity stepper.
  - A full-width maroon rounded “Add to Cart” button with cart icon.
  - A “Shipping & Delivery” accordion (`<details>`) using existing policy text.
- **“More from *Mausam Artwork*” (p11):** 4 related products from the same category, using the p11 tile.
- **Customer reviews strip:** title, stars, and “Be the first to write a review”. A “Write a Review” button would need a reviews backend that doesn't exist, so **leave it out** until there's a backend task for it. Don't ship a dead button.

### Phase 6 — Remaining pages

`WorkshopPage.tsx`, `PolicyPage.tsx`, `CustomerApp`, `GuestOrderPage`, `CartDrawer`, `CheckoutModal` and `LoadingSkeleton` get the new tokens, buttons and `SectionHeading`. No layout changes beyond what's needed to look consistent. Skeletons are updated to the new tile shapes.

---

## 4. Shared building blocks to create (Phase 1, used everywhere)

- `src/components/ui/Button.tsx` — variants `solid | pill | light | link`, renders `<a>` or `<button>`.
- `src/components/ui/SectionHeading.tsx` — `label?`, `title`, `italicPart?`, `subtitle?`, `align`.
- `src/components/ui/icons.tsx` — line icons used by the footer, gifting steps and cart button.
- `src/components/ui/Carousel.tsx` — scroll-snap track with prev/next and dots, reduced-motion aware. Used by reviews, movements on mobile, and related products on mobile.

## 5. Things to keep working

- Admin-managed homepage content (`HomepageContent`), with preview mode falling back to `src/data.ts`.
- Cart, variant selection, Razorpay checkout and account routes. No changes to their logic.
- Hash shop routes (`#shop/<category>`) and pathname product routes. Existing links and the sitemap stay valid.
- Accessibility:
  - one `h1` per page
  - tabs and carousels keyboard operable
  - visible focus
  - 44px touch targets
  - alt text from product data
- Performance: hero image `fetchpriority="high"`, everything else lazy, videos `preload="none"` with posters.

## 6. Verification per phase

1. `npx tsc --noEmit -p .` and `npm run build`.
2. `npm test` (node:test) still passes, especially `homepageContentValidation`.
3. Browser check at 390px, 768px and 1440px. No horizontal scroll, and the PDF frame is compared side by side.
4. Cart smoke test in preview mode: add from tile, add from product page, change quantity, open the drawer.
5. Build the deployment zip (source-only layout as before) when the owner wants that phase live.

## 7. Suggested order and size

| Phase | Effort | Can ship alone |
|---|---|---|
| 1 Tokens + shell | ~1 day | Yes, changes the whole site's look immediately |
| 2 Homepage | ~1.5 days | Yes |
| 3 Shop | ~0.5 day | Yes |
| 4A Collections grid | ~0.25 day | Yes (4B is a separate backend task) |
| 5 Product page | ~1 day | Yes |
| 6 Remaining pages | ~0.5 day | Yes |

Commit after each phase. The current uncommitted work (everything since `c5ead81`) should be committed first, so the redesign starts from a clean base.
