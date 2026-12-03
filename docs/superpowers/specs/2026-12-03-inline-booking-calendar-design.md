# On-page booking calendar (homepage) — design

Date: 2026-12-03. Status: awaiting approval.

## Why

Booking a free consultation should take fewer steps. Today every "Book" button on the homepage opens Calendly in a new tab, so the visitor leaves the site to pick a time. Showing Michael's calendar on the homepage removes that hop. This is piece 1 of 2; piece 2 (trimming the homepage to five sections, layout "B" chosen 2026-12-03) follows separately.

## Goals

- A homepage section, `#book`, near the end of the page that shows the Calendly calendar inline (pick a day, pick a time, enter name and email) without leaving the site.
- The homepage's in-page booking buttons (hero, pricing, closing banner) scroll to `#book` instead of opening a new tab.
- "Send a message" stays visible: a link directly under the calendar ("Rather write first? Send Michael a message →"), plus the existing hero secondary button.
- A fallback link under the calendar: "Calendar not loading? Open it in a new tab" → `{{BOOKING_URL}}`.
- Count completed bookings in GA4, not just clicks, if the plain frame delivers Calendly's `calendly.event_scheduled` message.

## Non-goals

- Other pages keep their current booking buttons (new tab). The shared nav and sticky-pill partials are unchanged in this piece.
- No homepage restructuring (that is piece 2).
- No change to `webhook-server/` — bookings still arrive through the existing Calendly webhook.

## Anti-goals (failure even if it works)

- Calendly code or tracking loading at the top of the homepage for every visitor.
- Sending any invitee data (name, email, event or invitee URIs) to GA4.
- A dead end: a blank box with no way to book when Calendly is slow or blocked.
- Creating real bookings on Michael's calendar during testing.

## Approaches considered

1. **Plain `<iframe>` with native `loading="lazy"`** (chosen). No third-party script on our page; the browser only loads the frame when the visitor scrolls near it, and it works without our JavaScript. Trade-off: fixed height, so on narrow screens the calendar may scroll inside its box.
2. Calendly's `widget.js` inline embed, lazy-loaded. Auto-sizes and documents its events, but runs Calendly's JavaScript on the homepage.
3. Calendly popup widget. Dropped: it is an overlay, not the on-page calendar the user picked.

User picked 1 on 2026-12-03, with the condition: if completed bookings cannot be detected without `widget.js`, come back before switching.

## Decided

- iframe `src` = `{{BOOKING_URL}}?embed_domain=www.lehr-law.com&embed_type=Inline` — the booking URL still comes only from `js/booking-url.js` via the token.
- GA4 event `book_consult_scheduled` with `link_location: "home-inline"` and `page_path` only, sent from a `message` listener that checks `event.origin === "https://calendly.com"` and `data.event === "calendly.event_scheduled"`. The payload is never forwarded.
- In-page booking links keep `data-cta="book-consult"` so `book_consult_click` still fires; they drop `target="_blank"` and the "(opens in a new tab)" text since they now stay on the page.

## Builder's calls (marked as such)

- Frame height per breakpoint (Calendly's own guidance is ~700px; measure the real month view at 390px and 1440px).
- Whether `#book` replaces the current closing banner (`#get-started`) or sits just above it.
- Sticky pill: it already hides near in-page booking buttons (`sticky-cta.js:21`); add `data-hides-sticky-cta` to `#book` if it overlaps the calendar.
- E2E: block `calendly.com` with `page.route` so tests never reach the real calendar; assert the section, the frame's `src` and `loading`, the fallback and message links, and that hero/pricing buttons point to `#book`. Verify the message channel manually by observing a non-booking Calendly message (e.g. page height or profile viewed) in a real browser, never by completing a booking.

## Open, outside this piece

- The privacy policy does not mention Calendly, though booking already goes through it today. Draft a one-line addition for Michael's approval (legal page); not a blocker for this piece, since the embed does not add a new processor.
