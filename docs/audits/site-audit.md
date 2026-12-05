# Technical, Accessibility, Performance & California SB 37 Compliance Audit

**Target site:** `https://www.lehr-law.com` (Michael Lehr, Attorney at Law — San Francisco Estate Planning)
**Audited revision:** `origin/main` commit `a1008de` (on isolated branch `docs/technical-and-sb37-audit`)
**Audit date:** 2026-12-04
**Scope:** All 12 Vite HTML pages (`index.html`, `services.html`, `process.html`, `results.html`, `faq.html`, `what-to-expect.html`, `contact.html`, `thank-you.html`, `booking-confirmed.html`, `privacy-policy.html`, `disclaimer.html`, `attorney-advertising.html`), partials (`public/partials/*`), CSS (`public/css/**`), JavaScript (`public/js/**`), `public/.htaccess`, `public/images/**`, `public/fonts/**`, and `vite.config.js`.

> **Parallel-work exclusion note:** Per audit scope guardrails, items already being remediated by Agent 1 are intentionally excluded from this report: `Elder Law` removal, `Google Meet` / `45–60 minute` consultation mismatches, the `$500` hospital travel policy, and the `$5,980` / Case Study 01 statutory probate fee math.

---

## 1. Executive Summary

Across the 12-page static Vite build, the codebase already has a strong baseline in several areas: self-hosted variable `.woff2` fonts, `srcset`/`sizes` on the hero portrait, `noopener` on external links, `aria-expanded`/`aria-controls` on the FAQ accordion, `loading="lazy"` on embeds, and zero prohibited superlative claims (`"best"`, `"top attorney"`, `"expert"`, `"certified specialist"`) across marketing pages.

However, the audit identified **29 total findings** (**4 Critical, 11 High, 10 Medium, 4 Low**), split into **21 site technical & marketing compliance findings** and **8 legal-page review items** reserved for Michael Lehr's approval:

| Audit Track                                                        | Critical | High   | Medium | Low   | Total  |
| ------------------------------------------------------------------ | -------- | ------ | ------ | ----- | ------ |
| **Site Technical & Marketing Compliance** (Sections 2 & 3)         | 3        | 9      | 7      | 2     | 21     |
| **For Michael Lehr's Legal Review** (`privacy/disclaimer/adv`, §4) | 1        | 2      | 3      | 2     | 8      |
| **Combined Totals**                                                | **4**    | **11** | **10** | **4** | **29** |

### Breakdown by Category

- **WCAG 2.1 AA Accessibility (10 findings — 1 Critical, 4 High, 4 Medium, 1 Low):**
  The skip-to-main-content link fails to move keyboard focus on all 12 pages (`A11Y-01`), the homepage probate calculator has multiple ARIA/live-region/validation gaps (`A11Y-02`), several gold-opacity borders and slider controls fail the 3:1 non-text contrast threshold (`A11Y-03`), `<header>` banner landmarks are missing or misplaced inside `<main>` (`A11Y-04`), and the Tally contact form iframe sits outside automated accessibility and focus-ring control (`A11Y-05`).
- **Performance, Core Web Vitals & Vite Asset Hygiene (7 findings — 0 Critical, 4 High, 2 Medium, 1 Low):**
  `public/.htaccess` omits HTTP compression (`mod_deflate`/`mod_brotli`) and `.woff2` cache headers (`PERF-01`), assigns `immutable` 1-year caching to unhashed static images while giving Vite-hashed JS/CSS only 30 days (`PERF-02`), misses hero image preloading while hiding above-the-fold `<h1>`s at `opacity: 0` (`PERF-03`), and `public/index.html` JSON-LD `hasOfferCatalog` still carries stale lower starting prices (`PERF-04`).
- **California SB 37 & CRPC Rules 7.1–7.5 (4 non-legal-page findings — 2 Critical, 1 High, 1 Medium; plus 8 legal-page review items):**
  9 of 12 pages lack California State Bar `#235888` and an inline `"Attorney Advertising"` notice because the shared footer omits both (`SB37-01`); homepage case-study dollar figures (`$62,000`, `$2.4M`) lack an adjacent `"prior results do not guarantee a similar outcome"` / composite-scenario disclaimer (`SB37-02`); and both Calendly booking flows plus post-action confirmation pages lack an adjacent `"no attorney-client relationship / do not send confidential information"` notice (`SB37-03`). Inside the legal trio, `attorney-advertising.html` and `disclaimer.html` contradict each other on whether case studies are real anonymized matters or illustrative examples (`LEGAL-01`).

---

## 2. Severity-Ranked Findings Table (Technical & Marketing Compliance)

> Legal-page items (`LEGAL-01` through `LEGAL-08` in `privacy-policy.html`, `disclaimer.html`, and `attorney-advertising.html`) are separated into [Section 4](#4-for-michael-lehrs-legal-review).

| ID      | Category      | Severity | File:Line                                                                                                                                        | Issue                                                                                                                                                                                                                                                                              | Concrete Fix                                                                                                                                                                                                             |
| ------- | ------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A11Y-01 | Accessibility | Critical | `public/js/smooth-scroll.js:12,33-35`; `<main id="main">` across all 12 pages (e.g., `public/index.html:260,268`)                                | `smooth-scroll.js` intercepts `.skip-link` with `e.preventDefault()`, and `<main id="main">` lacks `tabindex="-1"`/`data-focus-on-jump`, leaving keyboard focus at the top of the page.                                                                                            | Add `tabindex="-1"` to `<main id="main">` on all 12 pages and move focus to the target inside `smooth-scroll.js` (or skip `e.preventDefault()` on `.skip-link`).                                                         |
| SB37-01 | SB 37 / CRPC  | Critical | `public/partials/footer.html:16-19,54-61` (affects 9 pages lacking Bar `#235888` in body)                                                        | Shared footer includes office address (`One Sansome Street, Suite 1400`) but omits `State Bar of California #235888` and inline `"Attorney Advertising"` / `"Prior results do not guarantee a similar outcome"` notice.                                                            | Add `State Bar of California #235888` and a conspicuous inline `"Attorney Advertising · Prior results do not guarantee a similar outcome..."` line to `public/partials/footer.html`.                                     |
| SB37-02 | SB 37 / CRPC  | Critical | `public/index.html:810-874`; `public/results.html:119-121,141-149,196,240,287`                                                                   | Homepage `"Three Cases, in Numbers"` displays `$62,000`, `4 people`, and `$2.4M` with no adjacent `"prior results do not guarantee a similar outcome"` or composite/dramatization disclosure.                                                                                      | Add a visible disclaimer inside `.results-highlights` (`public/index.html:865`) and align real-vs-composite wording across `index.html` and `results.html`.                                                              |
| A11Y-02 | Accessibility | High     | `public/index.html:479,480-489,505-525,556`; `public/js/probate-calculator.js:37-71,84-89,111-121`                                               | Slider lacks `aria-valuetext` and spams un-debounced `aria-live` updates; `#calcOutput` lacks accessible name and starts `hidden`; validation omits `aria-invalid`/`aria-describedby`; `#calcCta` falsely announces `(opens in a new tab)`; `$` prefix lacks `aria-hidden="true"`. | Add `aria-valuetext`, debounce slider announcements into a persistent live status node, name `#calcOutput`, bind error `aria-invalid`/`aria-describedby`, hide `$` prefix, and remove false `(opens in a new tab)` text. |
| A11Y-03 | Accessibility | High     | `public/css/sections/probate-calculator.css:42,47,104-137`; `faq.css:29,33`; `quiz.css:111-115`; `contact.css:107`                               | Non-text UI controls and borders fail WCAG 1.4.11 (`>= 3:1`): slider thumb (`2.36:1`), track (`1.17:1`), input borders (`1.15–1.21:1`), `:focus` border (`2.36:1`), quiz `"No"` border (`1.60:1`), `.contact-action` border (`2.21–2.36:1`).                                       | Darken light-surface borders/thumb/track to `--gold-text` (`4.81–5.14:1`) or `--stone` (`5.41–5.78:1`); raise quiz dark-surface border opacity to `rgba(255,255,255,0.35)`+.                                             |
| A11Y-04 | Accessibility | High     | `public/partials/nav.html:1`; `public/js/nav.js:10-12`; `public/index.html:268,272` (and all 11 inner pages)                                     | Site lacks a top-level `<header>` banner landmark on all 12 pages; `index.html:272` places `<header class="hero-content">` inside `<main>`; `<nav id="nav">` lacks static `aria-label="Primary"`.                                                                                  | Wrap `public/partials/nav.html` in `<header>`, add static `aria-label="Primary"` on `<nav id="nav">`, and change `public/index.html:272` `<header>` to `<div class="hero-content">`.                                     |
| A11Y-05 | Accessibility | High     | `public/contact.html:262-272,301-312`; `public/js/tally-embed.js:6-56`                                                                           | Contact form lives inside third-party Tally iframe (`4ax92A`) outside local accessibility tests/label control; lacks keyboard-focus ring (`booking-frame.js` pattern); uses obsolete `frameborder`/`marginheight`/`marginwidth`.                                                   | Audit live Tally `4ax92A` fields (`<label for>`, required/error states, submit text) or move to native form; drop obsolete iframe attributes; add focus-ring handling for `.tally-frame`.                                |
| PERF-01 | Performance   | High     | `public/.htaccess:33-53`                                                                                                                         | Missing gzip/Brotli compression rules (`mod_deflate`/`mod_brotli`) and no `ExpiresByType` / `Cache-Control` rules for `.woff2` fonts (188.5 KB).                                                                                                                                   | Add `ExpiresByType font/woff2 "access plus 1 year"`, add `woff2` to `Cache-Control`, and enable `mod_deflate` for text/HTML/CSS/JS/SVG/XML/JSON.                                                                         |
| PERF-02 | Performance   | High     | `public/.htaccess:47-52`; `vite.config.js:91-113`                                                                                                | Unhashed static images (`/images/*`, favicons) are cached `immutable` for 1 year, risking permanent staleness, while hashed `/assets/*` CSS/JS only get 30 days (`max-age=2592000`) without `immutable`.                                                                           | Scope `max-age=31536000, immutable` to hashed `/assets/` bundles and set a revalidatable `max-age=604800` for unhashed `/images/` and root icons.                                                                        |
| PERF-03 | Performance   | High     | `public/index.html:51-71,302-316`; `public/css/components/hero.css:39`; `public/css/base/animations.css:45-58`                                   | LCP hero portrait lacks `<link rel="preload" as="image" imagesrcset="..." imagesizes="...">` and uses `decoding="async"`; 81.5 KB italic font is preloaded on all 12 pages; above-the-fold `<h1>`s start at `opacity: 0`.                                                          | Preload the hero `srcset` on `index.html`, remove `decoding="async"` on the LCP `<img>`, drop unneeded italic font preloads, and render hero `<h1>`s at `opacity: 1` immediately.                                        |
| PERF-04 | Performance   | High     | `public/index.html:150,159,171,192`; `public/js/pricing.js:21-24`; `vite.config.js:37-50`                                                        | Homepage JSON-LD `hasOfferCatalog` has stale starting prices (`Will` `750` vs. `$795+`, `POA` `350` vs. `$395+`, `Trust Amendment` `500` vs. `$595+`) and string-typed `minPrice` for Living Trust.                                                                                | Export numeric constants from `public/js/pricing.js`, add tokens in `vite.config.js`, wire all JSON-LD `minPrice` values to tokens, and assert them in E2E tests.                                                        |
| SB37-03 | SB 37 / CRPC  | High     | `public/index.html:959-1017`; `contact.html:158-200,273-300`; `booking-confirmed.html:126-141`; `thank-you.html:102-135`                         | No `"no attorney-client relationship / do not send confidential information"` notice near `#book` (home & contact), above the fallback link under the Tally frame, or on post-action pages/questionnaire CTA.                                                                      | Place the concise notice directly adjacent to both Calendly booking sections, immediately below `.tally-frame` (above `.form-note--fallback`), and on `booking-confirmed.html`/`thank-you.html`.                         |
| A11Y-06 | Accessibility | Medium   | `public/faq.html:219-230,244-254,278-580`; `public/process.html:122-133`; `public/index.html:331-395,595-706`; `public/js/decorative-icons.js:4` | 3 decorative SVGs (`faq.html` search/clear icons, `process.html` play icon) are completely unhidden from screen readers; 23 others rely on runtime JS (`decorative-icons.js`).                                                                                                     | Add static `aria-hidden="true" focusable="false"` in HTML to all 26 decorative SVGs.                                                                                                                                     |
| A11Y-07 | Accessibility | Medium   | `public/faq.html:231-236,257-262,276-565`; `public/js/faq.js:120`                                                                                | 11 `.faq-question` buttons omit `type="button"` and lack `<h3>` heading wrappers; `#faqSearchInput` uses `type="text"` without `<label for>`; `#faqSearchStatus` fires on every keystroke.                                                                                         | Wrap `.faq-question` in `<h3>`, add `type="button"`, use `type="search"` + `<label class="sr-only" for="faqSearchInput">`, and debounce status updates (~300ms).                                                         |
| A11Y-08 | Accessibility | Medium   | `public/css/sections/faq.css:75-78`; `public/css/base/utilities-extra.css:22-25`                                                                 | `.faq-no-results a:hover` sets `--gold` on white (`2.36:1`, fails 4.5:1 AA); global `.text-gold-strong` defaults to `--gold` (`2.08–2.36:1` on light surfaces).                                                                                                                    | Change `faq.css:76` hover color to `var(--navy-mid)` and `utilities-extra.css:23` to `var(--gold-text)`.                                                                                                                 |
| A11Y-09 | Accessibility | Medium   | `public/attorney-advertising.html:288-294`; `public/index.html:284-286,292-293`                                                                  | External `target="_blank"` CalBar link omits `<span class="sr-only"> (opens in a new tab)</span>`; hero note `"Booking opens Calendly in a new tab."` contradicts `href="#book"` jump.                                                                                             | Add `<span class="sr-only"> (opens in a new tab)</span>` on `attorney-advertising.html:293` and update `index.html:293` to `"Pick a time directly below on this page."`                                                  |
| PERF-05 | Performance   | Medium   | `public/.htaccess:10-29`; `vite.config.js:227,316-334`                                                                                           | No custom `public/404.html` or `ErrorDocument 404`; `/index.html` is not 301-redirected to `/`; HSTS `max-age` remains `86400` (1 day); `Permissions-Policy` header missing.                                                                                                       | Add `public/404.html` (excluded from sitemap/`llms.txt`), add `ErrorDocument 404 /404.html` and `/index.html` → `/` 301 rule, raise HSTS to `31536000`, and add `Permissions-Policy`.                                    |
| PERF-06 | Performance   | Medium   | `public/index.html:302-315`; `public/images/michael-lehr.webp`; `public/favicon.svg`; `vite.config.js:99-117`                                    | Hero fallback `src="images/michael-lehr.webp"` is `1600×1600` (1:1) while declared `width="1200" height="1600"` (3:4); `favicon.svg` (19.4 KB) & `logo-mark.svg` (12.0 KB) bypass `ViteImageOptimizer`; no `site.webmanifest`.                                                     | Set `src="images/michael-lehr-1200.webp"`, minify SVGs with SVGO, and add `public/site.webmanifest` + `<link rel="manifest">`.                                                                                           |
| SB37-04 | SB 37 / CRPC  | Medium   | `public/services.html:215`; `public/faq.html:85,464-466`; `public/process.html:6,18,38,89`; `booking-confirmed.html:116`                         | `"Standalone Will & Directives"` displays bare `$250+` (`{{AHCD_PRICE}}`) without `"From"`; FAQ implies automatic ongoing law-change updates; `process.html` (`"Our Process"`) & `booking-confirmed.html` (`"before we talk"`) use plural phrasing.                                | Prefix `services.html:215` with `"From "`, soften `faq.html:465` to `"can update"`, and replace `"Our Process"`/`"before we talk"` with singular solo-attorney phrasing.                                                 |
| A11Y-10 | Accessibility | Low      | `public/css/base/animations.css:20-22`                                                                                                           | `.animate { opacity: 0 }` hides below-the-fold content permanently if JS fails or is disabled (only `prefers-reduced-motion` overrides it).                                                                                                                                        | Add `<noscript><style>.animate{opacity:1!important}</style></noscript>` or gate `.animate { opacity: 0 }` behind an `html.js` class.                                                                                     |
| PERF-07 | Performance   | Low      | `public/partials/head-analytics.html:2-5`; `public/index.html:1007`; `public/contact.html:262`; `public/js/main.js:4-24`                         | Missing `<link rel="preconnect">` hints for `googletagmanager.com`, `calendly.com`, and `tally.so`; `main.js` bundles all 21 site modules onto every page regardless of page features.                                                                                             | Add targeted `preconnect` tags for GA4 and embed origins, and optionally split page-specific modules via dynamic imports.                                                                                                |

> **Resolution status (2026-12-05):** every Critical and High finding was resolved in PR #150. The Medium and Low findings (`A11Y-06` to `A11Y-10`, `PERF-05` to `PERF-07`, `SB37-04`) are resolved on branch `fix/audit-medium-and-low`. Two parts were left out on purpose: `PERF-07`'s optional per-page module splitting (the preconnect hints shipped), and `SB37-04`'s JSON-LD fee sync, which `PERF-04` already covered. The FAQ law-change wording (`faq.html:85,465`) had already been qualified before this branch.

---

## 3. Detailed Findings by Category

### 3.1 WCAG 2.1 AA Accessibility

#### `A11Y-01` [Critical] — Skip-to-main-content link fails to move keyboard focus on all 12 pages

- **Criteria:** WCAG 2.4.1 (Bypass Blocks, Level A), 2.4.3 (Focus Order, Level A)
- **Where:** `public/js/smooth-scroll.js:4-37` (specifically line 12 `e.preventDefault()` and lines 33–35 `if (target.hasAttribute("data-focus-on-jump")) target.focus(...)`); all 12 HTML pages (`public/index.html:260,268`, `public/services.html:97,105`, `public/process.html:97,105`, `public/results.html:98,106`, `public/faq.html:187,195`, `public/what-to-expect.html:100,107`, `public/contact.html:128,135`, `public/thank-you.html:97,101`, `public/booking-confirmed.html:103,107`, `public/privacy-policy.html:100,106`, `public/disclaimer.html:100,106`, `public/attorney-advertising.html:103,109`).
- **Evidence:** Every page places `<a class="skip-link" href="#main">Skip to main content</a>` pointing to `<main id="main">`. Because `smooth-scroll.js` attaches to `a[href^="#"]`, clicking or pressing `Enter` on `.skip-link` calls `e.preventDefault()` (`smooth-scroll.js:12`) and scrolls visually, but only calls `target.focus()` if `data-focus-on-jump` is present (`smooth-scroll.js:33-35`). Only `#book` on `index.html:964` carries `data-focus-on-jump` and `tabindex="-1"`—none of the 12 `<main id="main">` landmarks have either attribute. Pressing `Tab` after activating `"Skip to main content"` therefore drops keyboard users back onto the navbar links instead of `<main>`. The same gap affects section jump links (e.g., `services.html` sub-nav `#which-service`, `#practices`, `#documents`, `#funding-checklist`, `#coordination`, `results.html` `#case-01`–`#case-03`).
- **Fix:**
  1. Add `tabindex="-1"` to `<main id="main">` across all 12 HTML files.
  2. In `public/js/smooth-scroll.js`, after scrolling, focus `target` whenever `anchor.classList.contains("skip-link")` or `target.hasAttribute("data-focus-on-jump")` (or for any anchor target, temporarily adding `tabindex="-1"` if not natively focusable).

#### `A11Y-02` [High] — Homepage probate calculator slider, live-region, validation, and CTA screen-reader defects

- **Criteria:** WCAG 1.3.1 (Info and Relationships), 4.1.2 (Name, Role, Value), 4.1.3 (Status Messages)
- **Where:** `public/index.html:479-560`; `public/js/probate-calculator.js:37-135`
- **Evidence:**
  1. **Unformatted slider announcement & live-region flooding:** `#estateValueSlider` (`public/index.html:505-514`) has `min="50000" max="5000000" step="25000" value="800000"`, with no `aria-valuetext`. Screen readers announce raw numbers (`"800000"`) instead of `"$800,000"`. In `public/js/probate-calculator.js:117-121`, every `input` event immediately invokes `calculate({ silent: true })`, updating `#calcProbateCost` and `#calcSavings` inside `aria-live="polite"` on every arrow-key step.
  2. **Unnamed `role="region"` & initially hidden `aria-live` container:** `#calcOutput` (`public/index.html:519-525`) sets `role="region"` without `aria-label` or `aria-labelledby`, preventing landmark identification, and starts with `hidden` (`display: none` in `public/css/sections/probate-calculator.css:162-164`), which prevents some screen readers from announcing the first calculation when `output.hidden = false` and text mutations occur in the same frame.
  3. **Incomplete error association:** `public/js/probate-calculator.js:37-71` injects `errorMsg` with `role="alert"`, but never sets `aria-invalid="true"` on `#estateValueInput` or adds `errorMsg.id` to `aria-describedby`.
  4. **Un-hidden currency prefix:** `<span class="calc-prefix">$</span>` (`public/index.html:479`) lacks `aria-hidden="true"`, so screen readers may read `"dollar"` alongside `"Estimated gross estate value"`.
  5. **False new-tab announcement on `#calcCta`:** After calculation, `public/js/probate-calculator.js:84-89` overwrites `#calcCta` (`href="#book"` on `public/index.html:556`) with `'Book a Complimentary Consultation<span class="sr-only"> (opens in a new tab)</span> →'`, even though `#book` is an on-page anchor jump.
- **Fix:** Set `slider.setAttribute("aria-valuetext", ...)` inside `syncSliderLabel`; debounce live-region announcements (~250ms) into a persistently mounted status node; add `aria-label="Probate cost estimate"` to `#calcOutput`; toggle `aria-invalid` and `aria-describedby` on `#estateValueInput`; add `aria-hidden="true"` to `.calc-prefix`; and remove `<span class="sr-only"> (opens in a new tab)</span>` from `probate-calculator.js:88`.

#### `A11Y-03` [High] — Non-text contrast failures (< 3:1) on interactive form controls and buttons

- **Criteria:** WCAG 1.4.11 (Non-text Contrast, Level AA — minimum 3.0:1 for UI component boundaries and graphical states)
- **Where & Measured Contrast Ratios:**
  - `public/css/sections/probate-calculator.css:112-137`: `.calc-slider` thumb (`--gold` `#c5a55a` on `--white` `#ffffff`) = **2.36:1** (also `--gold-a40` outer shadow is even lighter).
  - `public/css/sections/probate-calculator.css:104-111`: `.calc-slider` runnable track (`--gold-a20` over `--white`, blending to `#f3ede0`) = **1.17:1**.
  - `public/css/sections/probate-calculator.css:42,47`: `.calc-input-wrapper` default border (`--gold-a20` on `--cream-light` = **1.15:1**; on `--white` = **1.17:1**) and `:focus-within` border (`--gold` on `--white` = **2.36:1**).
  - `public/css/sections/faq.css:29,33`: `.faq-search-wrapper input` default border (`--gold-a25` on `--white` = **1.21:1**) and `:focus` border (`--gold` on `--white` = **2.36:1**).
  - `public/css/sections/quiz.css:111-115`: `.quiz-option-btn[data-answer="no"]` and `[data-answer="na"]` border (`rgba(255, 255, 255, 0.15)` over `rgba(255, 255, 255, 0.04)` on `--navy` `#0b1d33`) = **1.60:1** (text `--white-a50` on that surface passes AA at **4.89:1**, but the button boundary fails 3:1).
  - `public/css/sections/contact.css:107`: `.contact-action` call/email button border (`--gold` `#c5a55a` on `--white`/`--cream-light`) = **2.36:1 / 2.21:1**.
- **Fix:** Use `--gold-text` (`#806b3a`, **5.14:1** on white / **4.81:1** on cream-light) or `--stone` (`#6b6559`, **5.78:1** / **5.41:1**) for light-surface input borders, slider track/thumb, and `.contact-action` borders; raise `.quiz-option-btn[data-answer="no"|"na"]` border to at least `rgba(255, 255, 255, 0.35)` (>= 3:1).

#### `A11Y-04` [High] — Missing `<header>` banner landmark on all 12 pages and `<header>` nested inside `<main>` on `index.html`

- **Criteria:** WCAG 1.3.1 (Info and Relationships), 2.4.1 (Bypass Blocks)
- **Where:** `public/partials/nav.html:1`; `public/js/nav.js:10-12`; `public/index.html:268,272` (and all 11 other HTML files)
- **Evidence:** `public/partials/nav.html:1` opens directly with `<nav id="nav" {{NAV_CLASS_ATTR}}>`, leaving all 12 pages without a top-level `<header>` (`banner`) landmark. Meanwhile, `public/index.html:272` uses `<header class="hero-content">` inside `<main id="main">` (`index.html:268`), which HTML-AAM strips of its `banner` role. Additionally, `nav.html:1` omits a static `aria-label="Primary"`, relying on runtime JS (`public/js/nav.js:10-12`) to label it—even though 5 pages (`services.html`, `process.html`, `results.html`, `faq.html`, `what-to-expect.html`) include secondary `<nav>` landmarks (`Breadcrumb`, `Jump to section`).
- **Fix:** Wrap `public/partials/nav.html` in `<header>...</header>`, add `aria-label="Primary"` statically to `<nav id="nav">`, and replace `<header class="hero-content">` (`public/index.html:272,299`) with `<div class="hero-content">`.

#### `A11Y-05` [High] — Contact form (`contact.html`) relies on cross-origin Tally iframe outside automated accessibility/label control

- **Criteria:** WCAG 1.3.1 (Info and Relationships), 2.4.7 (Focus Visible), 3.3.1 (Error Identification), 3.3.2 (Labels or Instructions)
- **Where:** `public/contact.html:262-272,301-312`; `public/js/tally-embed.js:6-56`
- **Evidence:** `contact.html` contains zero native `<form>`, `<input>`, `<textarea>`, or `<label for>` elements; the entire inquiry form is loaded into `<iframe data-tally-src="https://tally.so/embed/4ax92A...">` (`contact.html:262-272`). As a result:
  1. `tests/e2e/accessibility.spec.js` (axe-core) cannot verify `<label for>`, `aria-required`, accessible validation errors, or submit button labeling inside the cross-origin frame.
  2. The iframe has no `src` attribute in HTML and requires `public/js/tally-embed.js` to populate it (without JS, only a `<noscript>` fallback link at `contact.html:301-312` is shown).
  3. Unlike the homepage Calendly iframe (`public/js/booking-frame.js:12-32` + `public/css/sections/booking.css:22-27`), `.tally-frame` has no keyboard-focus wrapper ring if the browser suppresses cross-origin iframe focus outlines.
  4. `contact.html:268-270` uses obsolete HTML4 attributes (`frameborder="0" marginheight="0" marginwidth="0"`).
- **Fix:** Audit the live Tally `4ax92A` form fields directly (explicit labels, required indicators, accessible error states, descriptive submit button such as `"Send message to Michael Lehr"`), or migrate to a native accessible HTML form backed by `webhook-server/`. Remove `frameborder`, `marginheight`, and `marginwidth` in favor of CSS (`border: 0` is already in `contact.css:134`) and add `.tally-frame` keyboard-focus ring handling.

#### `A11Y-06` [Medium] — Unhidden decorative SVGs missed by `decorative-icons.js` and missing static `aria-hidden="true"`

- **Criteria:** WCAG 1.1.1 (Non-text Content)
- **Where:**
  - Completely unhidden (neither static HTML nor in `public/js/decorative-icons.js:4`):
    - `public/faq.html:219-230` (`.search-icon` inside `.faq-search-wrapper`)
    - `public/faq.html:244-254` (clear icon inside `#faqSearchClear`)
    - `public/process.html:122-133` (play icon inside `#start-tour-btn`)
  - Hidden only at runtime by `public/js/decorative-icons.js:4`:
    - `public/index.html:331-395` (4 `.trust-item svg` icons)
    - `public/index.html:595-706` (8 `.pricing-feature svg` checkmarks)
    - `public/faq.html:278-580` (11 `.faq-icon` chevrons)
- **Fix:** Add `aria-hidden="true" focusable="false"` directly in HTML to all 26 decorative SVGs, removing runtime dependency on `public/js/decorative-icons.js`.

#### `A11Y-07` [Medium] — FAQ accordion heading semantics, missing `type="button"`, and un-debounced search status updates

- **Criteria:** WCAG 1.3.1 (Info and Relationships), 4.1.2 (Name, Role, Value), 4.1.3 (Status Messages)
- **Where:** `public/faq.html:231-236,257-262,276-565`; `public/js/faq.js:120`
- **Evidence:**
  1. All 11 `<button class="faq-question">` triggers (`faq.html:276,306,335,362,392,419,447,475,503,537,565`) lack `type="button"` and are not wrapped in `<h3>` headings under each `.faq-group-title` `<h2>` (`faq.html:274,390,473,535`).
  2. `#faqSearchInput` (`faq.html:231-236`) uses `type="text"` and relies solely on `aria-label` instead of `type="search"` with an explicit `<label for="faqSearchInput">`.
  3. `public/js/faq.js:120` binds `performSearch` directly to `input`, updating `#faqSearchStatus` (`role="status" aria-live="polite"`, `faq.html:257-262`) on every single character typed.
- **Fix:** Wrap each `<button type="button" class="faq-question">` in `<h3>`, use `type="search"` with a `<label class="sr-only" for="faqSearchInput">`, and debounce `searchStatus.textContent` updates (~300ms).

#### `A11Y-08` [Medium] — Hover contrast failure on FAQ no-results link & unsafe global `.text-gold-strong` utility

- **Criteria:** WCAG 1.4.3 (Contrast Minimum, 4.5:1)
- **Where:** `public/css/sections/faq.css:75-78`; `public/css/base/utilities-extra.css:22-25`
- **Evidence:** `.faq-no-results a:hover` (`faq.css:76`) sets `color: var(--gold)` (`#c5a55a`) on `var(--white)` (`#ffffff`), yielding **2.36:1**. Likewise, the shared utility `.text-gold-strong` (`utilities-extra.css:23`) sets `color: var(--gold)` (**2.08:1** on `--cream`, **2.21:1** on `--cream-light`, **2.36:1** on `--white`); its only current usage (`public/contact.html:242`) passes solely because `public/css/sections/contact.css:90-93` overrides it to `var(--gold-text)`.
- **Fix:** Change `faq.css:76` hover color to `var(--navy-mid)` (**14.4:1** on white) and change `utilities-extra.css:23` to `var(--gold-text)`.

#### `A11Y-09` [Medium] — External link missing new-tab notice & contradictory homepage CTA note

- **Criteria:** WCAG 2.4.4 (Link Purpose in Context), 3.2.2 (On Input)
- **Where:** `public/attorney-advertising.html:288-294`; `public/index.html:284-286,292-293`
- **Evidence:** `attorney-advertising.html:288-294` opens `https://www.calbar.ca.gov` with `target="_blank" rel="noopener"` without `<span class="sr-only"> (opens in a new tab)</span>`, unlike every other `target="_blank"` link on the site. On `public/index.html:293`, the note under the hero CTA still reads `"Booking opens Calendly in a new tab."`, contradicting the button above it (`index.html:284`, `href="#book"`, which scrolls to the embedded on-page calendar).
- **Fix:** Add `<span class="sr-only"> (opens in a new tab)</span>` inside `attorney-advertising.html:293` and update `public/index.html:293` to `"Pick a time directly below on this page."`

#### `A11Y-10` [Low] — Scroll-reveal `.animate { opacity: 0 }` hides below-the-fold content when JavaScript is unavailable

- **Where:** `public/css/base/animations.css:20-22`
- **Evidence:** `animations.css:45-58` rescues above-the-fold `.page-hero`, `.legal-hero`, and `.thank-you-hero` `.animate` blocks, and `accessibility.css:54-63` rescues `prefers-reduced-motion: reduce`, but all below-the-fold `.animate` sections remain `opacity: 0` if JS fails or is disabled.
- **Fix:** Add `<noscript><style>.animate{opacity:1!important}</style></noscript>` in `<head>`, or apply `opacity: 0` only when `html.js` is set synchronously in `<head>`.

#### Verified Passing — Accessibility

- **Single `<h1>` and logical heading hierarchy:** Verified across all 12 HTML pages (zero duplicate `<h1>`s and zero skipped heading levels; e.g., `h1` → `h2` → `h3` → `h4` on `results.html`, `h1` → `h2` → `h3` on `index.html`, `services.html`, `process.html`, `contact.html`).
- **Keyboard mobile drawer & focus trapping:** `public/js/nav.js:35-158` manages `aria-expanded`, `aria-hidden` synchronization across the `1240px` breakpoint, `inert` on `<main>` and `<footer>` when open, `Escape` close + focus restoration, and `Tab` wrap-around.
- **Sticky dock keyboard safety:** `public/js/sticky-cta.js:42-49,77-78` keeps `.sticky-dock` visible while `:focus-within` matches, preventing focus loss on mobile scroll-hide.
- **Native checkbox & button accessible names:** `public/services.html:410-461` wraps all 6 funding-checklist checkboxes inside `<label>` elements; icon-only buttons (`#stickyMessage` in `partials/sticky-cta.html:7`, `#faqSearchClear` in `faq.html:241`, `.mobile-toggle` in `nav.js:78`) have explicit `aria-label`s.
- **Text contrast of core design tokens:** Measured `--stone` (`#6b6559`) at **5.10–5.78:1**, `--gold-text` (`#806b3a`) at **4.53–5.14:1**, `--white-a50` on `--navy` / `--navy-deep` at **5.11–5.29:1**, `--white-a55` on `--navy-mid` at **5.38:1**, and `--gold` (`#c5a55a`) on `--navy` / `--navy-deep` / `--navy-mid` at **6.08–7.98:1** — all pass WCAG 2.1 AA normal text (4.5:1). `--gold-text-soft` (`#8d7c50`, **3.61:1** on `--cream`) is used solely for large decorative numbers (`process-step-number`, **64px**) and passes the 3:1 large-text threshold.

---

### 3.2 Performance, Core Web Vitals & Vite Asset Hygiene

#### `PERF-01` [High] — Missing HTTP compression (`mod_deflate`/`mod_brotli`) and `.woff2` font cache headers

- **Where:** `public/.htaccess:33-53`
- **Evidence:** `public/.htaccess` defines `mod_expires` and `mod_headers` rules for images, CSS, JS, and HTML, but omits `font/woff2` / `.woff2` from both `ExpiresByType` (lines 34–43) and `FilesMatch` (lines 47–52), leaving `fraunces-opsz-normal.woff2` (67.3 KB), `fraunces-opsz-italic.woff2` (81.5 KB), and `lexend-wght-normal.woff2` (39.7 KB) without explicit long-lived cache headers. There are also zero `mod_deflate` or `mod_brotli` directives for HTML, CSS, JS, SVG, XML, JSON, or `llms.txt`.
- **Fix:** Add `ExpiresByType font/woff2 "access plus 1 year"`, add `woff2` to the immutable `FilesMatch` (for `/fonts/` and `/assets/`), and add a `<IfModule mod_deflate.c>` `AddOutputFilterByType DEFLATE` block covering `text/html text/plain text/css application/javascript text/javascript application/json application/xml image/svg+xml`.

#### `PERF-02` [High] — `immutable` 1-year caching applied to unhashed static images while Vite-hashed CSS/JS bundles receive only 30 days

- **Where:** `public/.htaccess:40-52`; `vite.config.js:91-113`
- **Evidence:** `public/.htaccess:47-49` sets `Cache-Control "public, max-age=31536000, immutable"` for every `\.(webp|png|jpe?g|svg|ico)$`. Because `staticImagesPlugin` (`vite.config.js:91-113`) copies unhashed `logo-mark.svg`, `logo-mark-square.png`, `michael-lehr.webp`, and `og-card.jpg` to `/images/`, and Vite copies unhashed `favicon.ico`, `favicon.svg`, and `apple-touch-icon.png` to the root, updating any of those files leaves repeat visitors with stale assets for up to 1 year. Conversely, Vite's content-hashed `/assets/*.css` and `/assets/*.js` files only get `max-age=2592000` (30 days) without `immutable` (`public/.htaccess:50-52`).
- **Fix:** Apply `max-age=31536000, immutable` only to hashed `/assets/` files (and self-hosted `/fonts/*.woff2`), and serve unhashed `/images/*` and root icon files with a revalidatable TTL (e.g., `public, max-age=604800, stale-while-revalidate=86400`).

#### `PERF-03` [High] — LCP hero bottlenecks: missing hero image preload, `opacity: 0` fade-in on above-the-fold `<h1>`s, and 81.5 KB italic font preloaded everywhere

- **Where:** `public/index.html:51-71,302-316`; `public/css/components/hero.css:39`; `public/css/base/animations.css:45-58`
- **Evidence:**
  1. Every page preloads all three variable `.woff2` files (188.5 KB total), including `fraunces-opsz-italic.woff2` (81.5 KB) even on pages with no italic Fraunces above the fold (`privacy-policy.html`, `disclaimer.html`, `attorney-advertising.html`).
  2. On `index.html`, the LCP portrait (`<img class="hero-photo">`, lines 302–316) has `fetchpriority="high"` but no `<link rel="preload" as="image" imagesrcset="..." imagesizes="...">`, so discovery waits until HTML parsing reaches line 302 while competing with 3 font preloads, CSS, and GA4; it also sets `decoding="async"`, which can delay first paint of the LCP element.
  3. `.hero-content` (`hero.css:39`) and `.page-hero .animate` / `.legal-hero .animate` / `.thank-you-hero .animate` (`animations.css:45-58`) animate from `opacity: 0` (with a `0.15s` `delay-1` on inner-page `<h1>`s), pushing LCP later.
- **Fix:** Add `<link rel="preload" as="image" fetchpriority="high" imagesrcset="..." imagesizes="...">` for the hero portrait on `index.html`; remove `decoding="async"` on that LCP `<img>`; drop `fraunces-opsz-italic.woff2` preloads on pages without above-the-fold italic display text; and render above-the-fold hero headings at `opacity: 1` immediately (animating transform only or omitting `opacity: 0` above the fold).

#### `PERF-04` [High] — Stale/mismatched service starting prices in `public/index.html` JSON-LD `hasOfferCatalog`

- **Where:** `public/index.html:150,159,171,192`; `public/js/pricing.js:21-24`; `vite.config.js:37-50`
- **Evidence:** While visible HTML and `llms.txt` pull current December 2026 fees from `public/js/pricing.js` (`$2,495`, `$795+`, `$395+`, `$595+`), the `LegalService` JSON-LD catalog in `public/index.html` still hardcodes older prices:
  - Line 159 (`Will`): `"minPrice": 750` (actual: `$795+` in `pricing.js:21`)
  - Line 171 (`Power of Attorney`): `"minPrice": 350` (actual: `$395+` in `pricing.js:22`)
  - Line 192 (`Trust Amendment`): `"minPrice": 500` (actual: `$595+` in `pricing.js:24`)
  - Line 150 (`Complete Living Trust Package`): `"minPrice": "{{TRUST_PACKAGE_PRICE_VALUE}}"` emits a string `"2495"` instead of a numeric value (`2495`) as used on lines 159/171/183/192.
- **Fix:** Export numeric constants (`WILL_ONLY_PRICE`, `POA_PRICE`, `AHCD_PRICE`, `TRUST_AMENDMENT_PRICE`) from `public/js/pricing.js`, register them in `GLOBAL_TOKENS` (`vite.config.js:37-50`), replace lines 150, 159, 171, 183, and 192 with unquoted numeric token references, and assert JSON-LD prices in `tests/e2e/pricing-consistency.spec.js`.

#### `PERF-05` [Medium] — Missing custom `404.html`, `/index.html` canonical redirect gap, and 1-day HSTS

- **Where:** `public/.htaccess:10-29`; `vite.config.js:227,316-334`
- **Evidence:**
  1. No `public/404.html` or `ErrorDocument 404 /404.html` rule exists; broken URLs on Bluehost fall back to generic server error pages with no site navigation.
  2. `public/.htaccess:10-18` redirects non-`www` and plain HTTP to `https://www.lehr-law.com/`, but does not 301-redirect `/index.html` to `/`, leaving both URLs resolvable despite `<link rel="canonical" href="https://www.lehr-law.com/">` (`index.html:13`).
  3. `public/.htaccess:26` still sets `Strict-Transport-Security "max-age=86400"` (1 day, initial rollout value per comment at lines 22–25), and no `Permissions-Policy` header is configured.
- **Fix:** Create `public/404.html` (`noindex`, added to `rollupOptions.input` and `NOINDEX_PAGES` in `vite.config.js:227`), add `ErrorDocument 404 /404.html` and a `/index.html` → `/` 301 redirect in `.htaccess`, raise HSTS to `max-age=31536000` once HTTPS is confirmed, and add a restrictive `Permissions-Policy` header.

#### `PERF-06` [Medium] — Hero fallback `<img>` aspect-ratio mismatch, unoptimized SVGs bypassing `ViteImageOptimizer`, and missing web manifest

- **Where:** `public/index.html:302-315`; `public/images/michael-lehr.webp`; `public/favicon.svg`; `public/images/logo-mark.svg`; `vite.config.js:99-117`
- **Evidence:**
  1. `public/images/michael-lehr.webp` has natural dimensions `1600×1600` (1:1 square, 176.3 KB), whereas all four `srcset` candidates (`600`–`1200`) are 3:4 portrait (`600×800`, `720×960`, `900×1200`, `1200×1600`) and `public/index.html:303,314-315` sets `src="images/michael-lehr.webp"` with `width="1200" height="1600"`. (It remains needed in `STATIC_IMAGES` for JSON-LD `index.html:88,229` unless a 3:4/1:1 distinction is documented.)
  2. `public/favicon.svg` is **19,371 bytes** (unminified paths with 3 decimal places) and `public/images/logo-mark.svg` is **11,974 bytes**; `staticImagesPlugin` (`vite.config.js:99-117`) copies `STATIC_IMAGES` via `copyFileSync`, bypassing `ViteImageOptimizer`.
  3. No `public/site.webmanifest` or `<link rel="manifest">` exists.
- **Fix:** Change `public/index.html:303` fallback `src` to `images/michael-lehr-1200.webp` (3:4, matching `width="1200" height="1600"`); run `svgo` over `public/favicon.svg` and `public/images/logo-mark.svg`; and add `public/site.webmanifest` referencing `logo-mark-square.png` (512×512) and `apple-touch-icon.png` (180×180).

#### `PERF-07` [Low] — Missing `preconnect` hints for third-party origins and single shared JS bundle across all 12 pages

- **Where:** `public/partials/head-analytics.html:2-5`; `public/index.html:1007`; `public/contact.html:262`; `public/js/main.js:4-24`
- **Evidence:** Pages load `https://www.googletagmanager.com/gtag/js` (all 12 pages), `https://calendly.com` (`index.html`), and `https://tally.so` (`contact.html`) without `<link rel="preconnect">` hints. Additionally, `public/js/main.js` statically imports all 21 site modules onto every page (even minimal pages like `thank-you.html` and the three legal pages).
- **Fix:** Add `<link rel="preconnect" href="https://www.googletagmanager.com" crossorigin>` in `head-analytics.html` and origin-specific `preconnect` tags on `index.html` (`calendly.com`) and `contact.html` (`tally.so`). Optionally guard/lazy-load heavy page-only modules (`probate-calculator.js`, `quiz.js`, `funding-checklist.js`).

#### Verified Passing — Performance & Vite Hygiene

- **Build & SEO file generation (`vite.config.js`):** All 12 HTML pages are registered in `build.rollupOptions.input` (`vite.config.js:317-333`); `seoFilesPlugin` emits `.html`-suffixed `sitemap.xml` URLs matching `<link rel="canonical">`, excludes `noindex` pages (`thank-you.html`, `booking-confirmed.html`), and generates `robots.txt` + `llms.txt` cleanly.
- **On-demand heavy vendor splitting:** `fuse.js` (`public/js/faq.js:33`) and `driver.js` (`public/js/onboarding-tour.js:17-18`) are dynamically imported only on interaction/page match.
- **Embed CLS protection:** Both `#bookingFrame` (`public/index.html:1012`, `public/css/sections/booking.css:50,73`, `public/js/booking-frame.js`) and `.tally-frame` (`public/contact.html:268,271`) use `loading="lazy"` and explicit height reservations.

---

### 3.3 California SB 37 & CRPC Rules 7.1–7.5 Compliance (Non-Legal Pages)

#### `SB37-01` [Critical] — Missing California State Bar `#235888` and inline "Attorney Advertising" notice on 9 of 12 pages

- **Authorities:** CRPC Rules 7.2(c) (identifiable responsible lawyer) & 7.3 (advertising labeling); Cal. Bus. & Prof. Code §§ 6157–6158.7 (including SB 37, effective Jan 1, 2026)
- **Where:** `public/partials/footer.html:16-19,54-61` (and 9 pages whose body omits Bar `#235888`: `services.html`, `process.html`, `results.html`, `faq.html`, `what-to-expect.html`, `thank-you.html`, `booking-confirmed.html`, `privacy-policy.html`, `disclaimer.html`)
- **Evidence:** `public/partials/footer.html:16-19` displays Michael Lehr's name and bona fide San Francisco office (`One Sansome Street, Suite 1400, San Francisco, CA 94104`) on all 12 pages, and lines 57–61 link to `attorney-advertising.html`. However, the footer omits `State Bar of California #235888` and any inline `"Attorney Advertising"` / `"Prior results do not guarantee a similar outcome"` notice. Consequently, 9 of 12 pages—including key landing and post-action pages (`services.html`, `results.html`, `thank-you.html`, `booking-confirmed.html`)—never display Michael's Bar number anywhere in the visible document.
- **Fix:** Add `State Bar of California #235888` to `.footer-tagline` (or `.footer-copy`) and add a clear inline disclosure sentence in `public/partials/footer.html` (e.g., `"Attorney Advertising · Michael Lehr, State Bar of California #235888 · Prior results do not guarantee a similar outcome. Content is general information, not legal advice, and does not create an attorney-client relationship."`).

#### `SB37-02` [Critical] — Homepage case-study dollar figures (`$62,000`, `$2.4M`) lack adjacent disclaimer & composite/real-matter clarity

- **Authorities:** Cal. Bus. & Prof. Code §§ 6157.2(c), 6158.3 (SB 37); CRPC Rule 7.1 (false/misleading outcome expectations)
- **Where:** `public/index.html:810-874`; `public/results.html:119-121,141-149,196,240,287`
- **Evidence:**
  1. On `public/index.html:810-874` (`Three Cases, in Numbers`), three prominent outcome cards display `$62,000`, `4 people`, and `$2.4M` beneath `"Anonymized, illustrative case studies: what each family's plan saved or settled"` (`index.html:814-815`) with **no adjacent disclaimer** stating that prior results do not guarantee a similar outcome or clarifying whether the examples are composite/illustrative scenarios rather than actual client outcomes.
  2. On `public/results.html:141-149`, the `Important note` banner does state `"These examples are illustrative, with the facts anonymized. Past results do not guarantee future outcomes"`, but `"showing what planning changed for three families"` (`results.html:120-121`) and `"Service used: ..."` (`results.html:196,240,287`) still read like real client matters while `disclaimer.html` vs. `attorney-advertising.html` contradict each other on that exact point (`LEGAL-01`).
- **Fix:** Add a conspicuous disclaimer directly inside `.results-highlights` (`public/index.html:865`) matching `results.html`, and—once Michael confirms whether these are real anonymized matters or composite illustrations—apply unambiguous SB 37 disclosure language across both `index.html` and `results.html`.

#### `SB37-03` [High] — Missing "No attorney-client relationship / do not send confidential information" notice near Calendly booking flows & post-action pages

- **Authorities:** CRPC Rules 1.18 (duties to prospective clients) & 7.1
- **Where:** `public/index.html:959-1017`; `public/contact.html:158-200,273-300`; `public/booking-confirmed.html:126-141,169-177`; `public/thank-you.html:102-135`
- **Evidence:**
  - `public/index.html:959-1017` (`#book` inline Calendly embed): Zero notice anywhere in the section.
  - `public/contact.html:158-200` (`#book` card): Zero notice alongside `"Open Michael's Calendar"`.
  - `public/contact.html:273-300` (`#message` Tally form): The notice is present at lines 289–300, but sits below the `.form-note--fallback` paragraph (`lines 273-288`) rather than directly beneath the form/submit area.
  - `public/booking-confirmed.html:126-141` (which invites visitors to fill out an external Tally questionnaire at `https://tally.so/r/xValXo` and states at line 173 `"The consultation itself is confidential"`) and `public/thank-you.html:102-135` carry no reminder that submitting a form, booking a slot, or filling out the pre-call questionnaire does not establish an attorney-client relationship.
- **Fix:** Add a concise notice (`"Booking a consultation or sending a message does not create an attorney-client relationship. Please do not include confidential or sensitive details before we agree to represent you."`) directly above/below `#bookingFrame` (`index.html:995`), inside `.contact-book-card` (`contact.html:188`), directly under `.tally-frame` above `.form-note--fallback` (`contact.html:273`), and on `booking-confirmed.html:131` and `thank-you.html:115`.

#### `SB37-04` [Medium] — Unqualified fee, service, and solo-practice wording nuances

- **Authorities:** CRPC Rules 7.1, 7.5
- **Where:** `public/index.html:159,171,192`; `public/services.html:215`; `public/faq.html:85,464-466`; `public/process.html:6,18,38,89`; `public/booking-confirmed.html:116`
- **Evidence:**
  1. Stale lower starting fees in `index.html` JSON-LD (`$750`, `$350`, `$500` vs. `$795+`, `$395+`, `$595+` — see `PERF-04`).
  2. `public/services.html:215`: `"Standalone Will & Directives"` renders bare `{{AHCD_PRICE}}` (`$250+`) in `.service-fee-price` without `"From"`, which could mislead a quick scanner into thinking a standalone Will starts at `$250+` (it starts at `$795+`).
  3. `public/faq.html:465-466` (and JSON-LD line 85): `"Michael updates the language when California law changes."` could be misread as an automatic ongoing monitoring/update promise; qualify to `"Michael can update your plan when California law or your circumstances change."`
  4. `public/process.html:6,18,38,89` (`"Our Process"`) and `public/booking-confirmed.html:116` (`"before we talk"`) use first-person plural pronouns on a solo-practitioner site (`CRPC Rule 7.5`).
- **Fix:** Sync JSON-LD fees (`PERF-04`), prefix `services.html:215` with `"From "`, qualify `faq.html:85,465`, and replace `"Our Process"` / `"before we talk"` with singular solo-attorney wording (`"The Process"`, `"before you talk"`).

#### Verified Passing — SB 37 & CRPC Rules 7.1–7.5

- **Bona fide office address:** `One Sansome Street, Suite 1400, San Francisco, CA 94104` appears on all 12 pages via `public/partials/footer.html:17-18` (and on `contact.html:221`, `index.html:95-98`, `attorney-advertising.html:230-231,270`, `disclaimer.html:241`, `privacy-policy.html:266`).
- **No prohibited superlatives or specialist claims:** Verified across all 9 marketing/transactional pages—zero occurrences of `"best"`, `"top attorney"`, `"expert"`, `"specialist"`, `"certified specialist"`, `"leading"`, `"premier"`, or unsubstantiated award/endorsement claims.
- **No client testimonials or fabricated `aggregateRating`:** Verified absent across all HTML and JSON-LD.
- **Prospective-client privacy note on Tally message form:** Present on `public/contact.html:289-300` (needs repositioning directly under the iframe per `SB37-03`).

---

## 4. For Michael Lehr's Legal Review

The items below live inside the three attorney-controlled legal pages (`public/privacy-policy.html`, `public/disclaimer.html`, `public/attorney-advertising.html`) and require Michael Lehr's legal sign-off before any substantive edits are made.

| ID       | Severity | File:Line                                                                                                  | Issue                                                                                                                                                                                                                                                                                                          | Recommended Action for Michael                                                                                                                                                                                                     |
| -------- | -------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LEGAL-01 | Critical | `public/attorney-advertising.html:171-179` vs. `public/disclaimer.html:144-152`                            | Contradictory representations on case studies (`"outcomes in specific matters"` vs. `"illustrative purposes only"` / `"may not reflect typical results"`).                                                                                                                                                     | Confirm whether Case Studies 01–03 are real anonymized matters or composite illustrations under SB 37 (B&P Code § 6157.2(c)) and align all 4 pages (`index.html`, `results.html`, `disclaimer.html`, `attorney-advertising.html`). |
| LEGAL-02 | High     | `public/attorney-advertising.html:205-213`                                                                 | `Awards and Recognition` boilerplate implies third-party awards/ratings exist on the site when none are published.                                                                                                                                                                                             | Remove this section unless actual, substantiated recognitions are added to the site.                                                                                                                                               |
| LEGAL-03 | High     | `public/privacy-policy.html:110,141-150,200-210,236-243`                                                   | Dated `"February 2026"`; omits actual third-party processors (**GA4**, **Calendly**, **Tally.so**) and `localStorage`; omits CalOPPA Do-Not-Track disclosure; cites CCPA without CPRA updates.                                                                                                                 | Update effective date; disclose GA4, Calendly, Tally.so, and `localStorage`; add CalOPPA DNT disclosure (B&P Code § 22575(b)(5)); add CPRA rights and contact/request workflow.                                                    |
| LEGAL-04 | Medium   | `public/attorney-advertising.html:181-203`; `public/disclaimer.html:134-142`; `booking-confirmed.html:173` | Formation bullet list (`attorney-advertising.html:187-192`) doesn't specify `"all of the following"`; web-form/Calendly/questionnaire submissions aren't named; consultation confidentiality (`CRPC 1.18`) vs. non-confidential web inquiries needs clear separation.                                          | Clarify `"only when all of the following occur:"`, explicitly reference Tally forms, Calendly bookings, and pre-call questionnaires, and harmonize `CRPC Rule 1.18` wording across legal and booking pages.                        |
| LEGAL-05 | Medium   | `public/attorney-advertising.html:233-239`                                                                 | Blanket compliance warranty (`"This website and all communications from our firm comply with..."`) omits SB 37 / B&P Code §§ 6157–6159.2.                                                                                                                                                                      | Soften to intent (`"is intended to comply with the California Rules of Professional Conduct and California Business & Professions Code §§ 6157 et seq."`).                                                                         |
| LEGAL-06 | Medium   | `public/privacy-policy.html:115-274`; `disclaimer.html:141-260`; `attorney-advertising.html:167-305`       | Solo-practice plural pronouns (`"we," "our," "us," "our firm"`, `CRPC 7.5`); `privacy-policy.html` & `disclaimer.html` omit Bar `#235888`; all three omit phone `(415) 800-1795` in Contact sections; `disclaimer.html:210-217` describes all pricing as `"base rates"` without noting statutory probate fees. | Convert plural pronouns to `"Michael Lehr"` / `"the firm"`, add Bar `#235888` and `(415) 800-1795` to all three Contact blocks, and note statutory probate fees (`Probate Code §§ 10800, 10810`) in `disclaimer.html`.             |
| LEGAL-07 | Low      | `public/attorney-advertising.html:146-150`                                                                 | Publishes `"(final graduating class before the law school lost accreditation and closed)"` under Attorney Qualifications.                                                                                                                                                                                      | Confirm with Michael whether he wants to keep this parenthetical verbatim on the public advertising page.                                                                                                                          |
| LEGAL-08 | Low      | `public/attorney-advertising.html:288-295`                                                                 | Links to generic `https://www.calbar.ca.gov` instead of Michael's direct State Bar licensee profile (and lacks `(opens in a new tab)` text).                                                                                                                                                                   | Update link to `https://apps.calbar.ca.gov/attorney/Licensee/Detail/235888` (already in `index.html:247`) with `<span class="sr-only"> (opens in a new tab)</span>`.                                                               |

### Detailed Legal-Page Notes

1. **`LEGAL-01` [Critical] — Contradictory Case-Study Truthfulness Claims:**
   `public/attorney-advertising.html:173-174` states: `"Case studies and illustrative success stories presented on this website describe outcomes in specific matters."` By contrast, `public/disclaimer.html:148-151` describes them as `"for illustrative purposes only, are anonymized where noted, and may not reflect typical results"`, and `public/results.html:144-145` calls them `"illustrative, with the facts anonymized"`. Under California SB 37 (`Cal. Bus. & Prof. Code §§ 6157.2(c), 6158.3`) and `CRPC Rule 7.1`, if any case study is a composite or dramatization rather than a real client matter, claiming it describes `"outcomes in specific matters"` is misleading; conversely, if they are real anonymized matters, every page must state that clearly alongside `"prior results do not guarantee a similar outcome."`
2. **`LEGAL-02` [High] — Phantom "Awards and Recognition" Section:**
   `public/attorney-advertising.html:205-213` carries template language beginning `"Any awards, recognitions, or ratings mentioned on this website..."` even though no awards or ratings appear anywhere on the site (nor should any be added without substantiation). Keeping this section creates confusion for visitors and reviewers.
3. **`LEGAL-03` [High] — Privacy Policy Statutory & Processor Gaps:**
   `public/privacy-policy.html` (`Last Updated: February 2026`, line 110) omits disclosures for the site's actual third-party data processors—**Google Analytics 4** (`public/partials/head-analytics.html`), **Calendly** (`public/index.html:1007`, `public/js/booking-url.js`), and **Tally.so** (`public/contact.html:262`, `public/booking-confirmed.html:133`)—as well as client-side `localStorage` persistence (`public/js/funding-checklist.js:9`). It also lacks the **CalOPPA "Do Not Track" (DNT) signal disclosure** (`Cal. Bus. & Prof. Code § 22575(b)(5)`), states `"We may collect: IP address and location data"` (lines 142–147), and references CCPA (`lines 238-246`) without CPRA updates or instructions on how a California resident submits a privacy request.
4. **`LEGAL-04` [Medium] — Relationship Formation & Prospective-Client Confidentiality Alignment:**
   `public/attorney-advertising.html:185-192` lists 4 conditions for forming an attorney-client relationship without `"all of the following"`, and neither `attorney-advertising.html:194-203` nor `disclaimer.html:134-142` explicitly names Tally forms, Calendly bookings, or the optional pre-call questionnaire. Meanwhile, `public/booking-confirmed.html:173` and `public/what-to-expect.html:183` tell visitors `"the consultation itself is confidential"`, which aligns with `CRPC Rule 1.18` (prospective client consultation duties) and should be harmonized with the legal pages so visitors understand the difference between unsolicited web/email submissions and the scheduled consultation.
5. **`LEGAL-05` [Medium] — Blanket Compliance Warranty:**
   `public/attorney-advertising.html:233-239` asserts as fact that `"This website and all communications from our firm comply with the California Rules of Professional Conduct"` and makes no mention of `Cal. Bus. & Prof. Code §§ 6157–6159.2` (SB 37). Legal counsel normally phrases this as good-faith intent rather than an absolute representation.
6. **`LEGAL-06` [Medium] — Solo-Practice Pronouns, Bar #, Phone, and Fee Scope Across All Three Legal Pages:**
   All three legal pages repeat `"we"`, `"our"`, `"us"`, and `"our firm"` (e.g., `privacy-policy.html:115-247`, `disclaimer.html:141-259`, `attorney-advertising.html:167-303`) despite Michael Lehr practicing solo (`CRPC Rule 7.5`); `privacy-policy.html` and `disclaimer.html` omit Bar `#235888`; all three omit `(415) 800-1795` in their Contact blocks; and `disclaimer.html:210-217` describes all site prices as `"base rates"`, omitting California statutory probate fees (`Probate Code §§ 10800, 10810`).
7. **`LEGAL-07` [Low] — Law School Parenthetical Confirmation:**
   `public/attorney-advertising.html:146-150` publishes `"(final graduating class before the law school lost accreditation and closed)"`—verify whether Michael intends to keep that parenthetical verbatim.
8. **`LEGAL-08` [Low] — Direct State Bar Profile Link:**
   `public/attorney-advertising.html:288-294` points to `https://www.calbar.ca.gov` instead of `https://apps.calbar.ca.gov/attorney/Licensee/Detail/235888` (already used in `index.html:247`), and lacks `<span class="sr-only"> (opens in a new tab)</span>`.

---

## 5. Quick Wins Checklist (< 30 Minutes After Agent 1 Merges)

These high-impact fixes can be shipped immediately with minimal diff risk:

- [x] **Fix skip-link keyboard focus across all 12 pages (`A11Y-01`):** Add `tabindex="-1"` to `<main id="main">` in all 12 HTML files and focus the target inside `public/js/smooth-scroll.js` when activating `.skip-link`.
- [x] **Add State Bar `#235888` and `"Attorney Advertising"` notice to the global footer (`SB37-01`):** Update `public/partials/footer.html` so all 12 pages display Michael's Bar number, SF office address, and the `"Prior results do not guarantee a similar outcome"` disclosure.
- [x] **Add adjacent case-study disclaimer on `index.html` (`SB37-02`):** Insert the `Important note` disclaimer inside `.results-highlights` (`public/index.html:865`) right below the three outcome cards.
- [x] **Add `"no attorney-client relationship / no confidential details"` notices to booking flows & confirmation screens (`SB37-03`):** Add notices at `index.html` `#book`, `contact.html` `.contact-book-card` and immediately under `.tally-frame` (above `.form-note--fallback`), `booking-confirmed.html`, and `thank-you.html`.
- [x] **Sync JSON-LD `hasOfferCatalog` prices with `pricing.js` (`PERF-04`):** Replace hardcoded `750`/`350`/`500` in `public/index.html:159,171,192` (and string `"2495"` at line 150) with numeric tokens from `public/js/pricing.js` via `vite.config.js`.
- [x] **Enable compression & `.woff2` caching in `public/.htaccess` (`PERF-01`, `PERF-02`):** Add `mod_deflate`, `font/woff2` cache headers, and restrict `immutable` 1-year caching to hashed `/assets/*` (not unhashed `/images/*`).
- [x] **Fix WCAG 1.4.11 / 1.4.3 gold-contrast tokens (`A11Y-03`, `A11Y-08`):** Swap `--gold` / `--gold-a20` / `--gold-a25` on light-surface inputs, slider thumb/track, `.contact-action`, `.faq-no-results a:hover`, and `.text-gold-strong` to `--gold-text` or `--navy-mid`; brighten `.quiz-option-btn[data-answer="no"|"na"]` borders.
- [x] **Hide remaining decorative SVGs & fix CalBar / hero note (`A11Y-06`, `A11Y-09`):** Add `aria-hidden="true" focusable="false"` to the 3 unhidden SVGs in `faq.html`/`process.html`, add `(opens in a new tab)` to `attorney-advertising.html:293`, and fix `"Booking opens Calendly in a new tab."` on `index.html:293`.
- [x] **Remove false `(opens in a new tab)` & add `<header>`/`aria-label="Primary"` (`A11Y-02`, `A11Y-04`):** Drop the false `sr-only` span in `probate-calculator.js:88`, wrap `partials/nav.html` in `<header>` with static `aria-label="Primary"`, and change `index.html:272` `<header>` to `<div>`.
