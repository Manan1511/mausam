# Workshop Booking Section Design

## Intent

Give visitors a clear, prominent path to enquire about booking a Mausam workshop from the homepage and main navigation.

## Approaches

- **WhatsApp inquiry (chosen):** use the existing store WhatsApp contact and open a prefilled workshop inquiry. This fits the current contact setup and avoids implying that workshop dates or places are reserved online.
- **Slot booking with payment (deferred):** requires confirmed sessions, dates, capacity, prices, cancellation rules, and booking/payment handling that the project does not currently have.

## Design

- Preserve the homepage order: hero, Shop by collection, brand quote, Featured creations. Keep the workshop section after Featured creations and give it a distinct visual treatment with an always-visible “Book a workshop” CTA to `/workshops`.
- Add a dedicated `/workshops` page and a “Book a workshop” item to desktop and mobile navigation. Use the existing warm editorial and botanical visual style, with concise copy inviting visitors to ask about upcoming workshops. Do not publish invented workshop dates, prices, availability, or customer testimonials.
- On `/workshops`, the primary inquiry action opens WhatsApp with a prefilled question, using the WhatsApp contact saved in store settings. Normalize a local 10-digit or leading-zero 11-digit number to India's `+91`; preserve valid international numbers and approved WhatsApp links. If the contact is missing or invalid, keep the page informational and omit the WhatsApp action rather than inventing a contact link.
- Reuse existing storefront settings; do not add booking persistence, payment behavior, admin fields, or database changes.

## Scope boundary

This is a contact-led inquiry page only. It does not confirm a booking or hold a place. A full scheduling flow can be designed when the workshop schedule, prices, capacity, and booking rules are known.

## Implementation call

The storefront defaults to INR and India delivery. Therefore, a 10-digit local contact number is interpreted as Indian and receives country code `+91`; numbers from other countries must include their country code.
