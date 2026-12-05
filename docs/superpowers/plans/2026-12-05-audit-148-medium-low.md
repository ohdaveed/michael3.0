# Audit #148 Medium/Low Remediation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the remaining Medium and Low findings of issue #148 (`docs/audits/site-audit.md` §3.1–3.3): A11Y-06 through A11Y-10, PERF-05 through PERF-07, and SB37-04.

**Architecture:** These are static-site edits under `public/` (HTML, CSS, `.htaccess`, partials) plus two build-side changes: a 404-only link rewrite in `vite.config.js`, and the noindex page list in `scripts/verify-dist.mjs`. Every new behavior gets an E2E or fixture test.

**Tech Stack:** Vite 7 multi-page build, Playwright, node:test, Apache `.htaccess` (Bluehost).

**Spec:** `docs/audits/site-audit.md` §3.1–3.3, plus the user's task list for this branch (`fix/audit-medium-and-low`).

## Global Constraints

- Plain JS only. `public/js/` uses ESM. Never hardcode the booking URL or reply time.
- HSTS is `max-age=31536000` **without** `includeSubDomains`.
- `404.html` is `noindex` and is kept out of `sitemap.xml` and `llms.txt` (`NOINDEX_PAGES`).
- `site-facts-consistency.spec.js` and `consultation-wording.spec.js` must stay green.
- Don't commit until the user has seen the verification report.

## Review Focus

1. **A 404 at a nested path (`/a/b/missing`):** relative links in the nav and footer partials would resolve under `/a/b/`. Add a 404-only build transform that rewrites relative `href`/`src` values to root-absolute ones. The test asserts that the built `dist/404.html` has no relative `href="*.html"`.
2. **JavaScript disabled:** `.animate` content has to be visible. Add an E2E test with `javaScriptEnabled: false` that asserts a below-the-fold `.animate` element has computed opacity 1.
3. **Reduced motion combined with the `html.js` gate:** the `!important` rule in `accessibility.css` still wins, and the existing axe guard test covers it.
4. **Wrapping FAQ buttons in `<h3>`:** `.wte-body h3` (margin, colour) must not restyle the SEO-page accordions. Add a `.faq-item .faq-heading` reset (specificity 0,2,0 beats 0,1,1). The test asserts the heading's computed margin is 0.
5. **Fast typing in the FAQ search:** filtering stays instant and only the status text is debounced. The test types a query, then asserts the status announces once, with the final query.

---

### Task 1: A11Y-06: static `aria-hidden` on decorative SVGs

**Files:** `public/faq.html`, `public/process.html`, `public/index.html`, `public/partials/sticky-cta.html`; test `tests/e2e/accessibility.spec.js`

- [x] Test: on each of the 17 pages, every `svg` without `role="img"` in the **server HTML** (fetched with `request.get`, so not runtime JS) carries `aria-hidden="true"` and `focusable="false"`.
- [x] Add the attributes to the 14 SVGs in `faq.html`, 1 in `process.html`, 12 in `index.html` and 2 in `sticky-cta.html`.

### Task 2: A11Y-07: FAQ semantics and debounce

**Files:** the 6 FAQ pages, `public/js/faq.js`, `public/css/sections/faq.css`; test `tests/e2e/faq.spec.js`

- [x] Wrap every `.faq-question` as `<h3 class="faq-heading"><button type="button" class="faq-question" …>`, and add the `.faq-item .faq-heading { margin:0; font:inherit; color:inherit; line-height:inherit }` reset.
- [x] `#faqSearchInput` becomes `type="search"`, with `<label class="sr-only" for="faqSearchInput">` and no `aria-label`.
- [x] `faq.js`: filtering stays synchronous; `searchStatus.textContent` is set through a 300 ms debounce, and clearing the search clears the status immediately.
- [x] Tests: each `.faq-question` is `button[type=button]` inside an `h3`; the search input has a label; after typing "trust" one character at a time, the status ends up as the final text only.

### Task 3: A11Y-08: contrast

- [x] `faq.css` `.faq-no-results a:hover` gets `var(--navy-mid)`; `utilities-extra.css` `.text-gold-strong` gets `var(--gold-text)`.

### Task 4: A11Y-09: new-tab notice and hero note

- [x] Add `<span class="sr-only"> (opens in a new tab)</span>` to the CalBar link in `attorney-advertising.html`.
- [x] `index.html` hero note: replace "Booking opens Calendly in a new tab." with "Pick a time directly below on this page."
- [x] Test (homepage-polish): `.hero-consult-note` does not contain "new tab".

### Task 5: PERF-05: 404, redirect, headers

**Files:** create `public/404.html`; modify `public/.htaccess`, `vite.config.js` (input, `NOINDEX_PAGES`, 404 link rewrite), `scripts/verify-dist.mjs` and its test

- [x] `404.html`: `noindex`, the four includes minus `sticky-cta`, root-absolute assets, and links to `/`, `/services.html` and `/contact.html`.
- [x] `.htaccess`: `ErrorDocument 404 /404.html`; `RewriteCond %{THE_REQUEST} \s/index\.html[\s?]` → `RewriteRule ^index\.html$ https://www.lehr-law.com/ [L,R=301]`; HSTS `max-age=31536000`; `Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()"`.
- [x] `verify-dist.mjs`: a `NOINDEX_PAGES` list (post-action pages plus `404.html`) drives both the indexable filter and the noindex checks. Fixture test: a `404.html` without noindex fails.
- [x] E2E: `/404.html` has the noindex meta, and its three help links resolve.

### Task 6: PERF-06: hero fallback, SVGO, manifest

- [x] `index.html` hero `src` becomes `images/michael-lehr-1200.webp`.
- [x] Run SVGO on `favicon.svg` and `logo-mark.svg`. Render each before and after at 2 sizes in Chromium and pixel-diff them; the diff should be about 0.
- [x] Add `public/site.webmanifest` (name, short_name, icons `/images/logo-mark-square.png` 512 and `/apple-touch-icon.png` 180, theme `#0b1d33`), with `<link rel="manifest">` on every page, and verify the built manifest's icon URLs resolve.

### Task 7: SB37-04: wording

- [x] `services.html` AHCD fee cell becomes "From {{AHCD_PRICE}}".
- [x] `process.html`: "Our Process" becomes "The Process" (title, og, twitter, breadcrumb).
- [x] `booking-confirmed.html`: "before we talk" becomes "before you talk".
- [x] The FAQ law-change wording is already fixed (`faq.html:85,473`), so there is nothing to do there.

### Task 8: A11Y-10: no-JS `.animate`

- [x] `head-analytics.html` gets a synchronous `<script>document.documentElement.classList.add("js")</script>` before GA.
- [x] In `animations.css`, `.animate { opacity:0 }` becomes `.js .animate { opacity:0 }`.
- [x] E2E: with JavaScript disabled, `index.html` `#book .animate` (or the first below-the-fold `.animate`) has computed opacity 1.

### Task 9: PERF-07: preconnect

- [x] `head-analytics.html`: `preconnect https://www.googletagmanager.com`.
- [x] `index.html`: `preconnect https://calendly.com` and `https://assets.calendly.com`.
- [x] `contact.html`: `preconnect https://tally.so`, plus Calendly only if that page embeds it (it links out, so skip it there).

### Task 10: Audit doc and verification

- [x] Mark A11Y-06 to A11Y-10, PERF-05 to PERF-07 and SB37-04 as resolved in `site-audit.md`, and tick the quick-win boxes they complete.
- [x] Run `npm run check`, `npm run build`, `node scripts/verify-dist.mjs --dir dist`, `node --test scripts/verify-dist.test.mjs` and `npx playwright test`, all green.
- [x] Report to the user before committing.
