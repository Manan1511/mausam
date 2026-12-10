# Workshop Booking Section Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Highlight workshops on the homepage and provide a dedicated `/workshops` page with a configured WhatsApp inquiry.

**Architecture:** Keep the homepage CTA independent of backend settings and point it to a dedicated lazy-loaded workshop route. The page reads public store contact settings using the existing storefront API pattern and shows the WhatsApp inquiry action only when the contact is valid. Add the route to desktop/mobile navigation and the public sitemap; add no booking persistence or payment behavior.

**Tech Stack:** React, TypeScript, Tailwind CSS, existing Express storefront API.

**Spec:** `docs/superpowers/specs/2026-11-06-workshop-booking-section-design.md`

## Global Constraints

- Keep the homepage order: hero, Shop by collection, brand quote, Featured creations.
- Add a visually distinct workshop section after Featured creations with an always-visible “Book a workshop” link to `/workshops`.
- Add the `/workshops` page to desktop/mobile navigation and the public sitemap.
- Use the configured WhatsApp contact and prefill an inquiry about upcoming sessions on the workshop page.
- If WhatsApp is not configured or settings cannot be loaded, keep the page informational and omit the WhatsApp action.
- Do not invent workshop dates, prices, availability, customer testimonials, or a confirmed reservation.
- Do not add booking persistence, payment behavior, admin fields, or database changes.

## Review Focus

- No WhatsApp number: section remains visible without a broken CTA.
- 10-digit Indian, leading-zero Indian, or full international phone number: produces a normalized WhatsApp link with an encoded prefilled inquiry.
- HTTPS WhatsApp link: validates the host and destination, preserves supported link forms, and adds the prefilled inquiry text.
- Public settings request fails: section remains usable as informational content without an invalid link.
- Preview mode: avoid requesting live settings and avoid fabricating a WhatsApp contact.

---

### Task 1: Highlight workshop discovery and add a dedicated page

**Files:**
- Create: `src/components/WorkshopBooking.tsx`
- Create: `src/components/WorkshopPage.tsx`
- Create: `src/hooks/useWorkshopInquiry.ts`
- Modify: `src/App.tsx`, `src/components/Header.tsx`, and `public/sitemap.xml`
- Modify: `src/components/WorkshopBooking.tsx`

**Interfaces:**
- Consumes: existing route dispatch in `App.tsx`, `useCart()` for storefront mode, `storefrontApi.getPublicContact()` for the public WhatsApp contact, and existing `PublicStoreSettings` contact shape.
- Produces: a prominent `WorkshopBooking` homepage section with an internal CTA; a dedicated `WorkshopPage`; and a shared `useWorkshopInquiry()` hook returning a validated WhatsApp URL or `null`.

- [x] Move WhatsApp contact loading and URL validation into `useWorkshopInquiry()`; keep preview, missing-contact, and failed-request states link-safe.
- [x] Make the homepage section visually distinct and add an always-visible “Book a workshop” link to `/workshops`.
- [x] Create an editorial workshop page with a WhatsApp inquiry CTA when configured, an informational fallback when unavailable, and no invented schedules, prices, or reservation claims.
- [x] Add `/workshops` to app route dispatch, desktop/mobile header navigation, and `public/sitemap.xml`.
- [x] Preserve the homepage section after `<Bestsellers />` and before `<Craftsmanship />`.
- [x] Run `npm run build` to check TypeScript and the production client/server bundles. Do not create a deployment ZIP.
