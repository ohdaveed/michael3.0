# Sticky Dock Scroll-Hide Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On viewports below 768px, hide the sticky dock (`#stickyCta` + `#stickyMessage`) while the visitor scrolls down, and show it again on scroll up.

**Architecture:**

- A new scroll-direction helper in `public/js/hooks.js` reports `"up"` / `"down"` changes past a tolerance.
- `public/js/sticky-cta.js` adds `!(isPhone && scrollingDown)` to its existing show rule.
- `isPhone` comes from a `matchMedia` listener.
- No CSS or HTML changes: the existing `.visible` transition does the slide.

**Tech Stack:** Plain ESM JavaScript (no TypeScript) and Playwright e2e tests.

**Spec:** `docs/superpowers/specs/2026-12-04-sticky-dock-scroll-hide-design.md`

## Global Constraints

- Phone breakpoint: `(max-width: 767px)`. Desktop (≥768px) behaviour is unchanged.
- Tolerance: 8px.
- Reuse `hooks.js`: no ad-hoc scroll listener in `sticky-cta.js` (CLAUDE.md).
- These existing hide rules stay intact:
  - above the fold (`innerHeight * 0.8`);
  - while any `main [data-cta="book-consult"]` or `[data-hides-sticky-cta]` element is on screen;
  - not rendered on contact, thank-you or booking-confirmed.
- Commits use conventional commits and end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Rotation or resize across 768px while hidden.** When the viewport grows to desktop width, the dock must reappear without needing a scroll.
2. **Sub-tolerance jitter.** An upward nudge under 8px, such as iOS rubber-banding, must not bring the dock back.
3. **Scrolling up into the fold.** Scrolling up all the way to the top on a phone must leave the dock hidden: `pastFold` still wins.
4. **Scrolling up while a booking surface is on screen.** Scrolling up slightly with `#book` still on screen must keep the dock hidden.
5. **iOS overscroll.** Negative `scrollY`, or `scrollY` past the maximum, must not register as direction changes. Clamp to `[0, scrollHeight - innerHeight]`. This can't be reproduced in Chromium, so check it by reading the code.

Items 1–4 have tests in Task 1. Item 5 is checked in code review.

---

### Task 1: Scroll-direction hide on phones

**Files:**

- Modify: `public/js/hooks.js`, to add `useScrollDirection` after `useScroll`.
- Modify: `public/js/sticky-cta.js`, in the `if (stickyCta)` block.
- Test: `tests/e2e/sticky-cta.spec.js`

**Interfaces:**

- Produces: `useScrollDirection(callback, { tolerance = 8 } = {}) → cleanup()`, exported from `hooks.js`.
  - `callback(direction: "up" | "down", scrollY: number)` fires only when the direction changes.
  - It uses the same rAF-throttled passive `scroll` listener pattern as `useScroll`.
  - The initial direction is `null`, so the dock shows as it does today until the first downward movement.

- [ ] **Step 1: Write the failing tests.** Add them to `tests/e2e/sticky-cta.spec.js` in a nested `test.describe("on a phone", …)` with `test.beforeEach` calling `page.setViewportSize({ width: 375, height: 812 })` and then `page.goto("/index.html")`. Use a helper:

```js
const scrollByY = (page, dy) => page.evaluate((d) => window.scrollBy(0, d), dy);
```

Tests (`stickyCta = page.locator("#stickyCta")`, `stickyMessage = page.locator("#stickyMessage")`):

- `"hides while scrolling down and returns on scroll up"`:
  - `scrollToSection(page, "#about")`, then `scrollByY(page, -50)`, and expect `stickyCta` to have class `visible`.
  - `scrollByY(page, 200)`, and expect `stickyCta` and `stickyMessage` **not** to have class `visible`.
  - `scrollByY(page, -50)`, and expect both to have class `visible`.
- `"ignores upward jitter under the tolerance"`:
  - `scrollToSection(page, "#about")`, then `scrollByY(page, 200)`, and expect hidden.
  - `scrollByY(page, -4)`, then `page.waitForTimeout(200)`, and expect `stickyCta` still not to have class `visible`.
- `"stays hidden when scrolling up past the fold"`:
  - `scrollToSection(page, "#about")`, then `scrollByY(page, 200)`.
  - `page.evaluate(() => window.scrollTo(0, 0))`, and expect not `visible`.
- `"stays hidden scrolling up while the calendar is on screen"`:
  - `scrollToSection(page, "#book")`, then `scrollByY(page, -50)`, and expect not `visible`.
- `"reappears when the viewport widens to desktop"`:
  - `scrollToSection(page, "#about")`, then `scrollByY(page, 200)`, and expect hidden.
  - `page.setViewportSize({ width: 1024, height: 812 })`, and expect `visible`.

Add one more test outside the phone block:

- `"does not hide on scroll down at desktop width"`:
  - `setViewportSize({ width: 1280, height: 800 })`, then `goto("/index.html")`.
  - `scrollToSection(page, "#about")`, then `scrollByY(page, 200)`, and expect `visible`.
  - Pick a scroll target that keeps every booking button off screen. If the 200px lands on one, use a smaller value and say so.

Also update the existing `"hides at the page end…"` test (375px, faq). After `scrollToSection(page, ".faq-grid")`, add `await scrollByY(page, -50);` before the `visible` assertion. A jump down now hides the dock on phones, and the test is about the page end, not about scroll direction.

- [ ] **Step 2: Run the tests and confirm the new ones fail.** Run `npx playwright test tests/e2e/sticky-cta.spec.js`.
  - Expected to FAIL: "hides while scrolling down…" and "ignores upward jitter…", which expect hidden but get visible.
  - The others may already pass, because existing rules cover them. That's fine: they guard against regressions.

- [ ] **Step 3: Implement `useScrollDirection` in `public/js/hooks.js`.** Keep an anchor `lastY`.
  - On each frame, read `y`, clamped to `[0, document.documentElement.scrollHeight - innerHeight]`.
  - If `Math.abs(y - lastY) < tolerance`, return **without** moving the anchor, so slow scrolls still accumulate.
  - Otherwise `dir = y > lastY ? "down" : "up"` and `lastY = y`. If `dir` differs from the previous direction, call `callback(dir, y)`.
  - Add a JSDoc block in the style of `useScroll`.

- [ ] **Step 4: Wire the helper in `public/js/sticky-cta.js`.**
  - Import `useScrollDirection`.
  - Inside `if (stickyCta)`:
    - `const phone = window.matchMedia("(max-width: 767px)")`;
    - `let scrollingDown = false`;
    - `show = pastFold && onScreen.size === 0 && !(phone.matches && scrollingDown)`.
  - `useScrollDirection((dir) => { scrollingDown = dir === "down"; update(); })`.
  - `phone.addEventListener("change", update)`.
  - Update the file's comment to explain the phone-only rule and why it exists: the dock covered body copy mid-scroll.

- [ ] **Step 5: Run the tests and confirm they pass.** Run `npx playwright test tests/e2e/sticky-cta.spec.js`. Expected: all pass.

- [ ] **Step 6: Run the full gate.** Run `npm run check && npm run test:e2e && npm run build`. Expected: everything is green, including `accessibility.spec.js` and the inner-pages specs that scroll.

- [ ] **Step 7: Commit.**

```bash
git add public/js/hooks.js public/js/sticky-cta.js tests/e2e/sticky-cta.spec.js
git commit -m "fix(sticky-cta): hide the dock while scrolling down on phones" \
  -m "On a phone the floating book/message dock sat over body copy mid-scroll. Below 768px it now slides away on downward scroll and returns on any upward scroll past 8px; desktop is unchanged. The page-end test now scrolls up before asserting the dock is visible, since a jump down hides it on phones." \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
