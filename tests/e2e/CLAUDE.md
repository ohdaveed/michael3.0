# tests/e2e/CLAUDE.md

Loads when working under `tests/e2e/`. How the suite runs (`npm run test:e2e`, CI retries) is in the root `CLAUDE.md`.

## `accessibility.spec.js`

It runs axe-core over all 19 public pages plus every `preview-*.html` with **no rules disabled**. It emulates `reducedMotion` in a `beforeEach`, which is load-bearing for coverage rather than just stability: `js/scroll-reveal.js` holds every `.animate` element at `opacity: 0` until it scrolls into view, and axe skips invisible elements, so without it most of each page below the fold is never scanned and whatever is mid-fade is sampled at a blended colour that never settles. It must be `page.emulateMedia()` — `test.use({ reducedMotion })` leaves the media query matching `no-preference` under Playwright 1.61.1, silently scanning far less than it appears to. A guard test asserts the emulation actually took hold, because the failure mode is a shrunken scan that still reports green.
