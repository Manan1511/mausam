# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Inferred from the current catalog and site copy: shoppers looking for candles, floral keepsakes, diffusers, and home décor for their spaces or as gifts.

## Product Purpose

Mausam Artwork provides an online storefront for browsing its products, choosing available variants, adding items to a cart, and placing orders. Success means customers can understand what is available and complete a purchase confidently.

## Positioning

Inferred from the current site copy: a handcrafted Indian brand centered on sculptural candles and everlasting floral keepsakes, with related fragrance and home décor products.

## Operating Context

The customer storefront and administration UI are separate parts of the same web application. Store staff manage homepage content, products, orders, inventory, and settings in `/admin`. The customer experience uses the native Express and MySQL commerce backend, Razorpay checkout, and account services.

## Capabilities and Constraints

- The storefront supports INR pricing, product availability, variants, cart updates, customer accounts, guest order lookup, policy pages, and checkout handoff.
- Preserve existing routes, admin-managed homepage fields, product and order data, MySQL integration, and payment verification.
- Preview mode intentionally disables payment. Do not make live payments during local verification.
- Do not claim delivery, materials, product properties, or services unless they appear in the current approved product or site content.
- The admin dashboard is outside the visual redesign scope.

## Brand Commitments

- Preserve the Mausam Artwork name, logo, product data, supplied imagery, and existing business copy.
- The user chose Doft Candles as a reference for composition, navigation, typography, spacing, and shopping experience. Use Mausam's own identity, content, products, and assets; do not reproduce Doft's brand, temporary promotions, or copy.

## Evidence on Hand

- Product photography and editorial imagery are bundled in `public/images/`.
- Existing product records and homepage content fields are served by the native storefront API and managed through the admin dashboard.
- Current homepage content includes announcement, hero, gifting, craftsmanship, editorial gallery, and featured product selections.
- Audience and positioning above are working inferences from the existing site and catalog, not separately supplied business research.

## Product Principles

- Keep product facts and availability consistent with the server-backed catalog.
- Make prices, variants, stock, and checkout state easy to understand.
- Keep product discovery and purchasing usable on phones and with a keyboard.
- Preserve the existing admin workflow and customer commerce behavior while changing presentation.
- Use Mausam's real products and imagery; do not invent merchandising claims.
