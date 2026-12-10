---
name: Mausam Artwork
description: An editorial storefront for handcrafted candles, floral keepsakes, and gifting.
colors:
  ink: "#201d1a"
  gold: "#a9875d"
  cream: "#fbfaf8"
  beige: "#f2efe9"
  border: "#e2ddd5"
  muted: "#6e665f"
  focus: "#51463a"
typography:
  display:
    fontFamily: "Cormorant Garamond, Georgia, serif"
    fontSize: "clamp(2.4rem, 6vw, 5rem)"
    fontWeight: 400
    lineHeight: 0.98
    letterSpacing: "normal"
  body:
    fontFamily: "Jost, Arial, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
  label:
    fontFamily: "Jost, Arial, sans-serif"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: "0.1em"
rounded:
  square: "0px"
  small: "4px"
  modal: "16px"
  pill: "9999px"
spacing:
  xsmall: "4px"
  small: "8px"
  medium: "16px"
  large: "24px"
  xlarge: "40px"
  section: "64px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.cream}"
    typography: "{typography.label}"
    rounded: "{rounded.square}"
    padding: "12px 28px"
    height: "48px"
  button-secondary:
    backgroundColor: "{colors.cream}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.square}"
    padding: "12px 24px"
    height: "48px"
  product-card:
    backgroundColor: "#ffffff"
    textColor: "{colors.ink}"
    rounded: "{rounded.square}"
    padding: "0px"
  search-field:
    backgroundColor: "{colors.cream}"
    textColor: "{colors.ink}"
    rounded: "{rounded.square}"
    padding: "0px 8px"
    height: "48px"
---

# Design System: Mausam Artwork

## Overview

**Creative North Star: “The Quiet Botanical Atelier”**

The storefront pairs the quiet confidence of an editorial boutique with the warmth of a working candle and floral atelier. Product photography carries the color and detail; cream, beige, and ink keep navigation and purchase decisions calm and legible. Cormorant Garamond gives large statements a graceful pace while Jost keeps labels, descriptions, and controls direct.

Layouts leave room around the objects and their names. Fine borders divide sections and controls without turning the page into a grid of heavy cards. Motion stays brief and purposeful, and the reduced-motion preference removes decorative movement.

**Key Characteristics:**
- Warm paper surfaces with restrained antique-gold accents.
- Large editorial serif headlines paired with compact sans-serif labels.
- Product photography, especially preserved roses and sculptural candles, remains the main visual texture.
- Flat product cards, precise rules, and square calls to action.

## Colors

The palette moves from warm paper to deep ink, with muted gold reserved for a small number of emphasis details.

### Primary
- **Atelier Ink**: Headings, body text, primary actions, and the strongest navigation states.
- **Muted Gold**: Small accents, hover details, and selected decorative elements.

### Neutral
- **Soft Cream**: The main page canvas and light text on dark actions.
- **Warm Beige**: Announcement surfaces, image placeholders, and gentle section contrast.
- **Fine Border**: Dividers and low-emphasis control outlines.
- **Stone Text**: Supporting copy, metadata, and secondary labels.
- **Focus Brown**: Visible keyboard focus against light surfaces.

**The Photograph First Rule.** Let product imagery supply the strongest color; keep interface accents quiet and use them to clarify actions.

## Typography

**Display Font:** Cormorant Garamond (with Georgia, serif fallback)  
**Body Font:** Jost (with Arial, sans-serif fallback)  
**Label Font:** Jost

**Character:** Cormorant Garamond gives hero and section headlines a composed editorial voice. Jost keeps product details, controls, and compact uppercase labels easy to scan.

### Hierarchy
- **Display** (400, `clamp(2.4rem, 6vw, 5rem)`, 0.98 line-height): Homepage hero headline.
- **Headline** (400–500, 2.25rem–3rem, close line-height): Shop and section headings.
- **Title** (500, 15px–18px, snug line-height): Product names and card titles.
- **Body** (400, 14px–16px, 1.5–1.75 line-height): Descriptions and explanatory copy, generally constrained to about 58–62 characters per line.
- **Label** (500, 11px, 0.1em–0.16em tracking, uppercase): Category names, eyebrows, and compact controls.

**The Two Voices Rule.** Use the serif for editorial statements and the sans serif for information a customer needs to scan or operate.

## Layout

The desktop storefront centers content in a maximum 1440px frame. The homepage hero uses three image columns with a restrained text panel in the center; below it, editorial sections alternate image-led features and product browsing. Product cards use a consistent 4:5 image window and can sit in horizontal rails.

At phone widths, navigation becomes a touch-friendly menu and the hero becomes one full-bleed image with a centered copy panel. Category tabs scroll horizontally when needed. Keep primary controls at least 44px high, preserve image subjects during responsive cropping, and avoid page-level horizontal overflow.

## Elevation & Depth

Depth comes from tonal surface changes and thin borders rather than raised product cards. Keep shadows for overlays and dialogs that must separate from the page; use only a light shadow on small floating controls.

**The Flat-At-Rest Rule.** Product and editorial cards remain flat; reserve stronger elevation for interactive overlays.

## Shapes

Most page surfaces and calls to action use square corners. Small rounded badges and fully rounded quantity/status pills are deliberate exceptions. The image gallery dialog uses a softly rounded upper edge on phones and a larger rounded frame on wider screens.

## Components

### Buttons
- **Primary:** Square, ink-filled actions with cream text; the hero uses a 48px minimum height and 28px horizontal padding.
- **Secondary:** Square, light buttons with a fine ink border and matching uppercase label style.
- **Hover / Focus:** Darken or lighten the button surface briefly; keep the 2px visible keyboard outline and 3px offset.

### Chips
- **Style:** Compact uppercase category and status labels on white or warm beige, with a thin border where selection needs a clear boundary.
- **State:** Active shop categories use an ink underline; inactive categories use a transparent underline and muted text.

### Cards / Containers
- **Product cards:** White, square-edged, flat surfaces with a 4:5 image, quiet category label, title, short description, selected variant when applicable, price, and full-width action.
- **Sections:** Use fine borders and changes between cream, beige, and white to establish order without adding unnecessary boxes.

### Inputs / Fields
- **Search:** Light surface or transparent field with a precise lower rule, 48px minimum height, and a clear label for assistive technology.
- **Focus:** Darken the rule and retain the visible keyboard focus outline.
- **Error / Disabled:** Keep the message adjacent to the affected control; reduce contrast only enough to show that an action is unavailable.

### Navigation
- **Desktop:** One inline row of compact links, with search, account, and bag utilities at the opposite edge.
- **Mobile:** A 44px-or-larger menu trigger opens a two-column list of 48px category links. Escape closes the menu and returns focus to the trigger.

### Featured Product Rail
Use restrained cards with a visible previous/next control. Keep the rail’s focus order predictable and make touch scrolling available without hiding product information.

## Do's and Don'ts

### Do:
- **Do** keep product photography at the center of the composition and use responsive crops that keep the subject visible.
- **Do** preserve strong focus indicators, minimum 44px touch targets, and reduced-motion behavior.
- **Do** use warm surfaces and thin borders to structure product browsing.

### Don't:
- **Don't** add heavy shadows to product cards or make every section a rounded container.
- **Don't** introduce high-saturation interface colors that compete with the product photography.
- **Don't** let visual styling obscure price, availability, selected variant, or checkout state.
