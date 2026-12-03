# On-page Booking Calendar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show Michael's Calendly calendar inside a `#book` section on the homepage and point the homepage's in-page booking buttons at it, so booking needs no new tab.

**Architecture:** A plain `<iframe loading="lazy">` whose `src` is built from the `{{BOOKING_URL}}` token, inside a new section that replaces the closing CTA banner on `index.html` only. A small listener in `analytics.js` turns Calendly's `calendly.event_scheduled` postMessage into a GA4 event carrying codes only.

**Tech Stack:** Static HTML/CSS/ESM via Vite; Playwright e2e.

**Spec:** `docs/superpowers/specs/2026-12-03-inline-booking-calendar-design.md`

## Global Constraints

- Booking URL comes only from `public/js/booking-url.js` via `{{BOOKING_URL}}`; never hardcode `calendly.com/lehrlaw/...` in a page.
- GA4 events send codes and locations only: never names, emails, event/invitee URIs, or the Calendly payload.
- iframe `src` = `{{BOOKING_URL}}?embed_domain=www.lehr-law.com&embed_type=Inline`.
- Tests never reach the real Calendly: every new or touched spec routes `/calendly\.com/` to `abort()`. Never complete a real booking.
- Plain JavaScript, ESM in `public/js/`. Prettier runs via hook; `npm run check` must pass.
- Other pages, `partials/nav.html` and `partials/sticky-cta.html` are unchanged.
- Copy follows `lehr-law-copy-qa` (no absolute claims) and contains no em dashes.

## Review Focus

1. Calendly blocked or slow (ad blocker, outage): the fallback link "Calendar not loading? Open it in a new tab" is visible without the frame having loaded. Test in Task 1.
2. Keyboard user activates the hero "Book" link: focus must land in `#book`, not stay on the hero (smooth-scroll calls `preventDefault`). Test in Task 1.
3. 390px phone: the section and frame cause no horizontal scroll. Test in Task 1.
4. A `message` event from another origin, or a non-booking Calendly event, must not fire `book_consult_scheduled`. Test in Task 2.
5. The sticky pill must not cover the calendar while `#book` is on screen. Test in Task 1.

---

### Task 1: `#book` section and in-page booking links

**Files:**

- Modify: `public/index.html` (hero CTA ~L281, pricing CTA ~L795, calculator CTA ~L937; replace the `cta-banner` section `#get-started` ~L955-984)
- Create: `public/css/sections/booking.css`; Modify: `public/css/styles.css` (append import at the end of the sections group)
- Modify: `public/js/smooth-scroll.js` (focus targets marked `data-focus-on-jump`)
- Modify: `tests/e2e/analytics.spec.js` (hero case no longer opens a popup)
- Create: `tests/e2e/booking-calendar.spec.js`

**Interfaces:**

- Produces: section `<section class="booking" id="book" data-hides-sticky-cta data-focus-on-jump tabindex="-1">`; iframe `#bookingFrame`; links `#bookingFallback` (new tab to `{{BOOKING_URL}}`) and `#bookingMessage` (`contact.html#contact`). Task 2 relies on `#bookingFrame` existing.

- [ ] **Step 1: Check nothing else depends on the banner.** Run `grep -rn "get-started\|cta-banner" tests/e2e public/js`. Any hit on `index.html` behavior gets updated in this task.

- [ ] **Step 2: Write the failing tests** in `tests/e2e/booking-calendar.spec.js` (route `/calendly\.com/` to abort in `beforeEach`):
  - `shows the calendar section with a lazy Calendly frame`: `#book` visible after scrolling to it; `#bookingFrame` has `loading="lazy"`, a `title`, and `src` matching `/calendly\.com\/lehrlaw\/estate-planning-consultation\?embed_domain=www\.lehr-law\.com&embed_type=Inline$/`.
  - `offers a fallback and a message link`: `#bookingFallback` visible, `href` starts with `https://calendly.com/`, `target="_blank"`; `#bookingMessage` visible with `href="contact.html#contact"`.
  - `in-page booking links point at #book`: every `main [data-cta="book-consult"]` on `/index.html` has `href="#book"` and no `target`.
  - `hero link moves focus into #book`: focus the hero `[data-cta="book-consult"]`, press Enter, expect `#book` to be focused (`document.activeElement.id === "book"`).
  - `no horizontal scroll at 390px`: viewport 390×844, scroll to `#book`, expect `document.documentElement.scrollWidth <= 390`.
  - `sticky pill hides while the calendar is on screen`: scroll `#book` into view, expect `#stickyCta` not to have class `visible`.

- [ ] **Step 3: Run to see them fail.** Run: `npx playwright test tests/e2e/booking-calendar.spec.js`. Expected: FAIL (no `#book`).

- [ ] **Step 4: Build the section.** Replace the `#get-started` banner on `index.html` with the `#book` section (navy band like the banner, calendar on a cream card). Copy:
  - h2: `Book Your Free <em>45-Minute Consultation</em>`
  - p: `Pick a day and time below. Meet by phone, Microsoft Teams, or in person, with evening and weekend times available.`
  - under the frame: `Rather write first? <a id="bookingMessage" href="contact.html#contact">Send Michael a message →</a>` and `Calendar not loading? <a id="bookingFallback" href="{{BOOKING_URL}}" target="_blank" rel="noopener">Open it in a new tab</a>`
  - iframe: `title="Choose a consultation time with Michael Lehr (Calendly)"`, `loading="lazy"`, width 100%, no border. Height in `booking.css`: start at 700px desktop, measure the real month view at 390px and 1440px in a browser with Calendly unblocked, and set heights so the time list fits without the page jumping.

- [ ] **Step 5: Point the three in-page buttons at `#book`.** `href="#book"`; remove `target`, `rel` and the `(opens in a new tab)` sr-only span; keep `data-cta="book-consult"` and the visible labels.

- [ ] **Step 6: Focus on jump.** In `smooth-scroll.js`, after `window.scrollTo`, if `target.hasAttribute("data-focus-on-jump")` call `target.focus({ preventScroll: true })`. Add a visible focus style for `.booking:focus-visible` only if the default outline is lost.

- [ ] **Step 7: Update the hero case in `analytics.spec.js`.** The hero link no longer opens a popup: for that case, click and poll `dataLayer` without `waitForEvent("popup")` (nav and sticky still open popups). Keep the `link_location: "hero"` assertion.

- [ ] **Step 8: Run the affected specs.** Run: `npx playwright test tests/e2e/booking-calendar.spec.js tests/e2e/analytics.spec.js tests/e2e/sticky-cta.spec.js tests/e2e/accessibility.spec.js`. Expected: all PASS.

- [ ] **Step 9: Commit.** `git commit -m "feat(home): book a consultation on the page instead of a new tab"`

### Task 2: `book_consult_scheduled` GA4 event

**Files:**

- Modify: `public/js/analytics.js`
- Modify: `tests/e2e/analytics.spec.js` (new `describe`)

**Interfaces:**

- Consumes: `#bookingFrame` from Task 1 (only to locate the page; the listener is window-level).
- Produces: `gtag("event", "book_consult_scheduled", { link_location: "home-inline", page_path })`.

- [ ] **Step 1: Write the failing tests** (`describe("book_consult_scheduled GA4 event")`, Calendly routes aborted). Dispatch synthetic events with `window.dispatchEvent(new MessageEvent("message", { origin, data }))`:
  - `fires once for a Calendly booking`: origin `https://calendly.com`, data `{ event: "calendly.event_scheduled", payload: { invitee: { uri: "https://api.calendly.com/x" } } }` → exactly one `book_consult_scheduled` entry with `link_location: "home-inline"`, `page_path: "/index.html"`, and no other keys (assert `Object.keys(args[2]).sort()` equals `["link_location", "page_path"]`).
  - `ignores other origins`: same data, origin `https://evil.example` → no entry.
  - `ignores other Calendly events`: origin `https://calendly.com`, data `{ event: "calendly.page_height" }` → no entry.

- [ ] **Step 2: Run to see them fail.** Run: `npx playwright test tests/e2e/analytics.spec.js -g book_consult_scheduled`. Expected: first test FAIL.

- [ ] **Step 3: Implement** a `window.addEventListener("message", …)` in `analytics.js` that returns unless `gtag` exists, `event.origin === "https://calendly.com"`, and `event.data?.event === "calendly.event_scheduled"`; then sends the event with only those two params. Never read `event.data.payload`.

- [ ] **Step 4: Run to see them pass.** Same command. Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -m "feat(analytics): count completed bookings from the on-page calendar"`

### Task 3: Verify against the real calendar and ship

- [ ] **Step 1: Prove the message channel without booking.** Run the worktree dev server on a free 52xx port with `--strictPort` (never set `PORT`), open `/index.html` in Playwright with Calendly unblocked, add a `message` listener that records `event.origin` and `event.data.event`, scroll to `#book`, wait for the frame. Expected: at least one message from `https://calendly.com` whose `event` starts with `calendly.` (e.g. `calendly.profile_page_viewed` or `calendly.page_height`). If none arrive, stop and report to the user before considering `widget.js` (spec condition).
- [ ] **Step 2: Screenshots** of `#book` at 1440×900 and 390×844 with the real calendar; console has only the known GA connection error.
- [ ] **Step 3: Full suite.** Run: `npm run check && npm run build && npm run test:e2e` (via the worktree config). Expected: all green; built `dist/index.html` contains no `{{`.
- [ ] **Step 4: Ship.** Push, open the PR, watch CI, ask the user before merging (merge deploys), then verify live: 200, `#book` present, frame `src` correct.
