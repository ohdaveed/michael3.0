# Sticky dock: hide while scrolling down on phones

**Date:** 2026-12-04 · **Size:** small change

## Why

On a phone, the floating dock (the round "send a message" button and the gold
"Book a Free Consultation" pill, `partials/sticky-cta.html`) sits on top of body
copy while you scroll. The overlap was seen on a real phone on the homepage,
under "Moving Your Assets Into the Trust". The goal is that the dock never covers
text while someone is reading.

## Goals / non-goals

- **Goal:** below 768px, the dock slides out of the way while the visitor scrolls
  down and comes back as soon as they scroll up.
- **Non-goal:** any change to desktop (768px and up). It keeps today's behaviour.
- **Non-goal:** changing the buttons themselves, their copy, or the pages that
  include the partial.
- **Anti-goal:** the dock flickering on small scroll jitter, or failing to come
  back. Either would make booking harder to find than it is today.

## Approaches

- **A. Hide on scroll down, show on scroll up (chosen).** This is the only option
  that removes the overlap while the visitor is actually reading, and it leaves
  the site's look unchanged.
- B. A full-width bar pinned to the bottom edge. Rejected: it permanently takes
  about 60px off every phone screen and looks heavier and more app-like than the
  rest of the site.
- C. Shrink the dock to a single round button. Rejected: it still covers text,
  just less of it.

## Design

- Add a direction signal to `public/js/hooks.js` (for example
  `useScrollDirection(callback, { tolerance })`), built on the same rAF-throttled
  passive scroll listener as `useScroll`. CLAUDE.md says to reuse `hooks.js`
  rather than add ad-hoc listeners. `useScroll` itself stays as it is: it only
  fires when the scroll position crosses its threshold.
- In `public/js/sticky-cta.js`, extend the existing rule
  `show = pastFold && onScreen.size === 0` with `&& !scrollingDown`. The new term
  applies only when `matchMedia("(max-width: 767px)")` matches, and the code
  re-evaluates when that media query changes (for example on rotation).
- Use a tolerance of about 8–10px, so small jitter and iOS rubber-banding don't
  toggle the dock.
- Any upward scroll larger than the tolerance shows the dock again, unless an
  existing rule still hides it.
- These existing rules stay as they are:
  - hidden above the fold;
  - hidden while an in-page booking button or `[data-hides-sticky-cta]` element
    is on screen, which includes `#book`;
  - hidden at the page end, so it doesn't cover the footer's legal links;
  - not rendered on contact, thank-you, or booking-confirmed.
- The existing `.sticky-cta` / `.visible` opacity and translate transition already
  provides the slide. No new CSS should be needed beyond what the transition
  requires.
- With reduced motion, the dock still hides and shows, but without the slide if
  the transition is suppressed elsewhere.

## Tests

In `tests/e2e/sticky-cta.spec.js`, at a phone viewport (375×812):

- Scrolling past the fold and then further down hides the dock.
- Scrolling up shows it again.
- At a desktop viewport, scrolling down does not hide it.

All existing sticky-CTA tests must still pass.

## Left to the builder

- The exact tolerance value.
- The name of the hook.
- Whether the direction state resets when the media query stops matching.
