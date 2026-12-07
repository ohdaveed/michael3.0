# Michael Lehr, Attorney at Law — Style Reference

Source of truth: [tokens.css](public/css/base/tokens.css), [styles.css](public/css/styles.css), and the 45 CSS partials under `public/css/`. Built with vanilla HTML/CSS/JS (no CSS framework).

## Tokens — Colors

### Backgrounds & Surfaces

| Role                  | Token           | Value                       | Where it's used                                                                                                        |
| --------------------- | --------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Dark canvas (deep)    | `--navy-deep`   | `#061221`                   | Home hero, `.page-hero`, `.thank-you-hero`, Practice Areas, Results Highlights, `footer`                               |
| Dark canvas (primary) | `--navy`        | `#0b1d33`                   | CTA Banner, Quiz section, dark callouts (`.doc-callout`, `.process-cta`), savings row, frames                          |
| Dark accent / hover   | `--navy-mid`    | `#132b47`                   | Italic `<em>` in light section titles, legal/wte/credential/case headings, reduced-transparency scrolled nav           |
| Light canvas (base)   | `--cream-light` | `#faf7f2`                   | Default `body`, Trust Bar, About, Pricing, Contact, Funding Checklist, Legal/WTE pages; cards on white                 |
| Light canvas (warm)   | `--cream`       | `#f5f0e8`                   | Alternating light bands (Why Choose, Process, Results Disclaimer, Next Steps)                                          |
| Pure white surface    | `--white`       | `#ffffff`                   | Alternating white bands (Documents, Video, Case Studies, FAQ), cards on cream bands, `.booking-widget`, inputs         |
| Dark card fill        | —               | `rgba(255, 255, 255, 0.03)` | `.practice-card`, `.result-card` (hover: `--white-a06` `rgba(255, 255, 255, 0.06)`)                                    |
| Dark widget fill      | —               | `rgba(255, 255, 255, 0.04)` | `.quiz-question-area`, `.quiz-result-view`                                                                             |
| Frosted nav           | —               | `rgba(6, 18, 33, 0.45)`     | `#nav` over dark heroes; `#nav.scrolled` and `#nav.nav-solid` use `rgba(11, 29, 51, 0.97)`; mobile drawer uses `0.98`  |
| Frosted subnav        | —               | `rgba(250, 247, 242, 0.92)` | Sticky `.section-subnav` with `backdrop-filter: blur(8px)`                                                             |
| Dark texture          | `--grain`       | Inline SVG noise `240×240`  | Layered via `::before` on dark sections (`.hero`, `.practices`, `.cta-banner`, `.quiz-section`, `.results-highlights`) |

### Borders & Dividers

| Role                      | Token                    | Value                           | Where it's used                                                                                              |
| ------------------------- | ------------------------ | ------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Subtle light card border  | `--gold-a12`             | `rgba(197, 165, 90, 0.12)`      | `.doc-card`, `.process-step`, `.faq-item`, checklist row dividers                                            |
| Standard light border     | `--gold-muted`           | `rgba(197, 165, 90, 0.15)`      | White cards on cream (`.pricing-card`, `.pricing-calculator`, `.funding-checklist-widget`), Trust Bar bottom |
| Input & subnav border     | `--gold-a20`             | `rgba(197, 165, 90, 0.2)`       | Form/calc inputs, `.booking-widget`, `.section-subnav` bottom, dark card hover border                        |
| Card hover border         | `--gold-a30`             | `rgba(197, 165, 90, 0.3)`       | `.doc-card:hover`, `.case-card:hover`, `.process-step:hover`, `.faq-item.active`, `.trust-divider`           |
| Strong gold border / ring | `--gold-a40`             | `rgba(197, 165, 90, 0.4)`       | `.quiz-result--good`, range thumb ring, sticky CTA shadow                                                    |
| Subtle gold tints         | `--gold-a05`/`a06`/`a08` | `rgba(197, 165, 90, 0.05–0.08)` | Checklist hover (`a05`), trust calc row & hero glow (`a06`), `.case-tag` & light button hover (`a08`)        |
| Dark-surface border       | `--white-a06`            | `rgba(255, 255, 255, 0.06)`     | `.practice-card`, `.result-card`, `.footer-top` bottom divider                                               |
| Dark secondary btn border | —                        | `rgba(255, 255, 255, 0.5)`      | `.btn-secondary` border on dark sections (WCAG non-text contrast)                                            |
| Subtle navy divider       | —                        | `rgba(11, 29, 51, 0.08–0.1)`    | `.case-card` border & internal dividers (`0.1`), `.results-disclaimer` & `.next-steps` (`0.08`)              |

### Text

| Role                           | Token                         | Value                              | Where it's used                                                                                           |
| ------------------------------ | ----------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Primary (on light)             | `--text-dark`                 | `#1a1a1a`                          | Light-section headings (`.section-title`, card `h3`, `.faq-question`, `.legal-title`), inputs             |
| Body (on light)                | `--text-body`                 | `#4a4540`                          | Default `body` copy, card paragraphs, list & table items                                                  |
| Muted (on light)               | `--stone`                     | `#6b6559`                          | Form labels, disclaimers, stat labels, trust bar & `.booking-trust` items, inactive subnav, `.why-card p` |
| Gold text (on light)           | `--gold-text`                 | `#806b3a`                          | Accessible gold on light: `.section-label`, card numbers, active subnav, `.link-gold`, checkbox accent    |
| Decorative gold (on `--cream`) | `--gold-text-soft`            | `#8d7c50`                          | Large decorative numbers on `--cream` (`.why-number`, solid `3.61:1` contrast; never use opacity on gold) |
| Primary (on dark)              | `--white`                     | `#ffffff`                          | Headings, active text, and icons on `--navy` / `--navy-deep`                                              |
| Secondary (on dark)            | `--white-a70` / `--white-a65` | `rgba(255, 255, 255, 0.70 / 0.65)` | Hero body, page-hero intro, thank-you lede, dark CTA paragraphs                                           |
| Muted (on dark)                | `--white-a60` / `a55` / `a50` | `rgba(255, 255, 255, 0.60–0.50)`   | Section intros (`a55`/`a60`), card descriptions & footer links (`a50`)                                    |

### Accent / Brand & Status

| Role         | Token          | Value     | Where it's used                                                                                                       |
| ------------ | -------------- | --------- | --------------------------------------------------------------------------------------------------------------------- |
| Brand accent | `--gold`       | `#c5a55a` | Primary CTA fill (`.btn-primary`, `.sticky-cta`, `.btn-booking`), `.nav-cta`, `.pricing-badge`, logo mark, focus ring |
| Accent hover | `--gold-light` | `#d4ba78` | Primary CTA hover fill, italic `<em>` on dark headings, links on dark sections, savings figure                        |
| Error        | `--error`      | `#c62828` | `.calc-error`                                                                                                         |

> Warning and info status tokens do not exist; informational callouts (`.video-note`, `.legal-callout`, `.legal-notice`, `.wte-callout`) use `--gold-muted` or `rgba(197, 165, 90, 0.1)` fill with a `3px`–`4px solid var(--gold)` left border.

---

## Tokens — Typography

Self-hosted (`public/fonts/*.woff2`, declared in `css/base/fonts.css`, preloaded from every page's `<head>`): **Fraunces** (variable roman + italic, `opsz` + `wght` `100..900`) and **Lexend** (variable `wght` `100..900`), latin subsets only. Root size is `html { font-size: 16px; }`.

- **Display / Serif** — `--serif`: `"Fraunces", Georgia, serif` (35 uses). Use for headings (`h1`–`h3`), brand wordmark, big stats/prices, FAQ questions, and quiz prompts.
- **Body / UI Sans** — `--sans`: `"Lexend", system-ui, -apple-system, Segoe UI, Roboto, sans-serif`. Use for `body`, navigation, buttons, labels, metadata, and forms.

| Style            | Family    | Size                                                                     | Weight            | Line height | Tracking / Case        | Where it's used                                                                                               |
| ---------------- | --------- | ------------------------------------------------------------------------ | ----------------- | ----------- | ---------------------- | ------------------------------------------------------------------------------------------------------------- |
| Home Hero H1     | `--serif` | `clamp(2.8rem, 5.5vw, 4.5rem)` (`<=480px`: `clamp(2rem, 9vw, 2.6rem)`)   | `400`             | `1.15`      | `-0.01em`              | `.hero h1` (`em` italic in `--gold-light`)                                                                    |
| Inner Page H1    | `--serif` | `clamp(2.5rem, 4vw, 3.5rem)`                                             | `400`             | `1.15–1.2`  | —                      | `.page-hero h1` (`.thank-you-hero` `2.25–3.25rem`; `.legal-title` `3rem`)                                     |
| Big Stat / Price | `--serif` | `3.5rem` (quiz score `4rem`; about `2.5rem`)                             | `400` (`300` why) | `1`         | —                      | `.price-number`, `.result-stat`, `.why-number`, `.stat-number`                                                |
| Section H2       | `--serif` | `clamp(2rem, 3.5vw, 2.8rem)` (`<=480px`: `clamp(1.65rem, 6vw, 2.25rem)`) | `400`             | `1.2`       | —                      | `.section-title` (`.cta-banner h2` `clamp(2rem, 4vw, 3rem)`)                                                  |
| Card / Sub H3    | `--serif` | `1.4rem`–`1.8rem` (`.why-card`/`.about-benefits` `1.3rem`)               | `500`             | `1.2–1.4`   | —                      | Card titles, `.legal-body h2` & `.wte-body h2` (`1.8rem`), `.faq-question` (`1.15rem`)                        |
| Lead / Intro     | `--sans`  | `1.05rem`–`1.1rem`                                                       | `300`             | `1.75–1.8`  | —                      | `.hero-body`, section intros                                                                                  |
| Body             | `--sans`  | `0.95rem`–`1rem` (dense cards `0.92rem`)                                 | `300`             | `1.7–1.85`  | —                      | Paragraphs, list items, inputs (`0.95rem`), `.faq-answer p`                                                   |
| Button / Nav     | `--sans`  | `0.85rem` (`.nav-cta`/subnav `0.8rem`)                                   | `400–500`         | `1`–`1.2`   | `0.06em–0.08em`, UPPER | `.btn-primary`, `.btn-secondary`, `.nav-links a`, `.section-subnav`                                           |
| Eyebrow / Label  | `--sans`  | `0.72rem`–`0.78rem`                                                      | `500–600`         | `1.4`       | `0.08em–0.2em`, UPPER  | `.section-label` (`0.72rem`, `0.2em`), form labels (`0.75rem`), `.case-tag`, `.booking-trust`, `.footer-copy` |

---

## Tokens — Spacing & Shapes

### Spacing Steps (actually used)

Base `1rem = 16px`. Common steps: `0.25rem` (4px), `0.5rem` (8px), `0.75rem` (12px), `1rem` (16px), `1.25rem` (20px), `1.5rem` (24px), `2rem` (32px), `2.5rem` (40px), `3rem` (48px), `4rem` (64px), `5rem` (80px), `6rem` (96px), `7rem` (112px), `10rem` (160px).

- **Section vertical padding:** `7rem 0` for standard sections (`5rem 0` on `.contact`); `6rem 0` for CTA Banner and Quiz; `5rem 0` for `.wte-content` and `.thank-you-booking`; `4rem 0` for Next Steps and Footer top; `3rem 0` for Trust Bar; `10rem 0 3rem–5rem` for `.page-hero` / `.legal-hero` (clears fixed `#nav`).
- **Card padding:** `2.5rem` to `3rem` on desktop (`2rem 1.25rem–1.75rem` on small screens).
- **Grid gaps:** `1.5rem` (3-col dark grids), `2rem` (2-col and 4-col grids), `5rem` (2-col editorial splits: Video, Contact; drops to `3rem` on tablet/mobile). About's `.about-benefits` is a 3-col grid with a `2rem` gap that stacks to one column at 1024px.

### Corner Radii

- **`0px` (sharp)** — Default for buttons (`.btn-primary`, `.btn-secondary`, `.btn-secondary-dark`, `.nav-cta`), cards, contact inputs, badges, and callouts.
- **`4px`** — `.skip-link`, `.mobile-toggle`, `.driver-popover` and `.driver-popover-btn` (onboarding tour).
- **`50px` (pill)** — `.sticky-cta` floating pill only.
- **`50%` (circle)** — `.process-step-number span` (`70×70`), range slider thumb (`18×18`).

### Borders & Hairlines

- **`1px solid`** — Standard for cards, inputs, secondary buttons, and section dividers.
- **`2px solid`** — Focus outlines (`:focus-visible`), `.process-step-number span`, active `.section-subnav` underline, dark card top hover accent (`::before`), `.btn-booking`.
- **`3px`–`4px solid var(--gold)` left accent** — Editorial highlight cards & callouts (`.doc-card::before` on hover `3px`, `.video-note` `3px`, `.legal-callout` `3px`, `.wte-callout` `3px`, `.legal-notice` `4px`, `.case-card::before` `4px`).
- **Section seam divider** — Centered `1px` gold gradient hairline (`width: min(320px, 60%)`) at the bottom of dark sections (`.practices`, `.cta-banner`, `.quiz-section`, `.results-highlights`).

### Shadows

Surfaces are flat at rest; shadows are reserved for hover elevation, floating chrome, and focus rings (note: `--shadow-sm`/`md`/`lg`/`glow` in `tokens.css` are currently unused):

- **Light card hover / active:** `0 4px 20px var(--black-a05)` (`.case-card:hover`, `.process-step:hover`), `0 2px 10px var(--black-a05)` (`.faq-item.active`), `0 2px 8px rgba(0, 0, 0, 0.05)` (`.booking-widget`).
- **Gold CTA glow:** `0 8px 30px var(--gold-a25)` (`.btn-primary:hover`), `0 4px 14px var(--gold-a25)` (`.btn-primary:active`), `0 4px 20px var(--gold-a40)` → `0 6px 30px rgba(197, 165, 90, 0.5)` (`.sticky-cta`).
- **Floating chrome:** `0 2px 30px rgba(0, 0, 0, 0.2)` (`#nav.scrolled`), `0 4px 20px rgba(0, 0, 0, 0.25)` (`.skip-link`), `0 10px 30px -15px rgba(2, 12, 27, 0.7)` (`.driver-popover`).
- **Global focus ring:** `outline: 2px solid var(--gold); outline-offset: 3px; box-shadow: 0 0 0 2px rgba(11, 29, 51, 0.65);` on `a`, `button`, `input`, `select`, `textarea`.

---

## Components

- **Primary button (`.btn-primary`)** — Sharp rectangle, `--gold` fill, `--navy` text, `0.9rem 2rem` padding, `0.85rem` uppercase `500`. Hover: `--gold-light`, `translateY(-2px)`, gold shadow. Active: `scale(0.96)`. Mobile `<=480px`: `min-height: 44px`. Paired with `.btn-secondary` inside `.cta-actions` (`flex`, `gap: 1rem`, centered). No `:disabled` CSS state exists.
- **Secondary button — dark bg (`.btn-secondary`)** — Transparent fill, `--white` text, `1px solid rgba(255, 255, 255, 0.5)`. Hover: `--gold` border and text. Active: `scale(0.96)`. Inside `.next-steps` (light bg), overridden to `--navy` text and `rgba(11, 29, 51, 0.25)` border.
- **Secondary button — light bg (`.btn-secondary-dark`)** — Defined in `buttons.css`: transparent fill, `--navy` text, `1px solid var(--navy)`. Hover: `--navy` fill, `--white` text. Active: `scale(0.96)`.
- **Nav CTA (`.nav-cta`)** — Gold outline (`1px solid var(--gold)`), `--gold` text, `0.55rem 1.4rem`, `0.8rem` uppercase. Hover: `--gold` fill, `--navy` text.
- **Quiet text link (`.btn-text`)** — Unbordered `0.95rem` `500` link (`--gold-text`, hover `--navy-mid`; on dark `.result-card` it is `--gold` at `0.85rem`, hover `--gold-light`); `.quiz-retake-btn` is muted translucent white on navy. Prose links inside `.page-hero p a` and `.breadcrumb-nav a` always carry an underline. No destructive button exists.
- **Sticky floating CTA (`.sticky-cta`)** — Fixed bottom-right pill (`border-radius: 50px`, safe-area inset aware, `z-index: 999`), `--gold` fill, `--navy` text, hidden until `.visible` fades/slides it in. Shown at `<=768px` only: above that the fixed `#nav` carries the phone number and booking button, and the corner belongs to the Clio Grow chat, which loads only above `768px` and only once the visitor scrolls past the first screen.
- **Booking widget & CTA (`.contact-book-card`, `.booking-widget`, `.btn-booking`, `.booking-trust`)** — Used on `contact.html` (`.contact-book-card`) and `thank-you.html` (`.thank-you-booking` / `.booking-widget`): white card (sharp `0px` corners, `1px solid var(--gold-a20)`, subtle shadow), large `--gold` `.btn-booking` (sharp `0px` corners, `1rem 2.5rem` on thank-you / `1rem 1.5rem` full-width in `.contact-book-card`, `0.95rem` uppercase with `0.08em` tracking; `0.85rem` on `<=480px`), and `.booking-trust` list (`0.75rem`, `--stone`).
- **Interactive inputs & embeds** — Contact intake uses an embedded Tally iframe (`tally-embed.js`) under `.form-intro-heading` (`Fraunces` `1.5rem`) with `.form-note` noscript fallback. Active native inputs: `.faq-search-wrapper input` (`--cream-light`, sharp corners, left icon, right clear button; focus switches to `--white` + `0 0 0 3px var(--gold-muted)`); `.calc-input-wrapper` (`--cream-light` + `$` prefix, `:focus-within` gold border) paired with `.calc-slider` (`44px`-tall hit area drawing a `4px` track, `24px` `--gold` circular thumb) and `.calc-error` (`--error`).
- **Cards (light sections)** — Sharp `1px` border (`--gold-a12`, `--gold-muted`, or `rgba(11, 29, 51, 0.1)`), `--cream-light` on white sections (`.doc-card`, `.case-card`, `.faq-item`) or `--white` on cream sections (`.pricing-card`, `.process-step`, `.funding-checklist-widget`). Hover brightens border to `--gold-a30`, adds subtle lift/shadow, and reveals a `3px` gold left accent on `.doc-card`.
- **Cards (dark sections)** — `.practice-card` (clickable `<a>`) and `.result-card`: `rgba(255, 255, 255, 0.03)` fill, `1px solid var(--white-a06)`, `2.5rem 2rem` padding. Hover: `--white-a06` fill, `--gold-a20` border, `translateY(-4px)`, and `2px` `--gold` top bar grows `0 → 100%`.
- **Navigation (`#nav`, `.section-subnav`, `.breadcrumb-nav`, `footer`)** — Fixed top bar (`z-index: 1000`) with frosted dark glass (`#nav.nav-solid` on light-hero pages so top-of-page contrast holds), Fraunces wordmark + `logo-mark.svg`, uppercase links with center-expanding `1px` gold hover underline, and `44×44` `.mobile-toggle` opening `.nav-links.open` drawer at `<=1024px` (from `1025px` to `1240px` the bar drops `.nav-tel` and tightens its gaps to fit). Inner pages add sticky `.section-subnav` (`top: 64px`, `z-index: 500`, active bottom `2px solid var(--gold)`) and underlined `.breadcrumb-nav` inside `.page-hero`.
- **Lists, Tables & Accordions** — `.faq-item` accordion (`.active` expands `max-height: 1000px`, rotates chevron `180deg`); `.comparison-table`, `.pricing-list`, and `.calc-output` use full-width flex rows with right-aligned Fraunces figures; `.funding-checklist-list` uses `18×18` checkboxes (`accent-color: var(--gold-text)`), gold progress bar, and line-through checked text; `.process-steps` uses `70×70` circular step badges that fill `--gold` on `.reached`.
- **Badges & Eyebrows** — `.section-label` / `.hero-label` (uppercase eyebrow with leading `30px`/`40px` `1px` gold rule), `.pricing-badge` (sharp top-right `--gold` corner tag), `.case-tag` (`--gold-a08` rectangular chip with `1px` gold border).
- **Onboarding Popover (`.driver-popover`)** — Driver.js tour popover styled in dark navy with `1px solid var(--gold)` border and `4px` radius. No general modal dialog component exists.
- **Accessibility & Motion states** — `.skip-link` (`z-index: 10001`), scroll-reveal `.animate` / `.animate.visible` (`fadeUp`, `.delay-1..4`), plus dedicated `@media` rules in `accessibility.css`, `prefers-contrast.css`, and `reduced-transparency.css` that disable motion, boost muted dark-surface text to `0.9`/`0.75` white, and replace blurred translucent chrome with solid navy/cream.

---

## Layout

- **Page container:** `.container` — `max-width: 1200px`, centered, `padding: 0 2rem` (`0 1.15rem` at `<=480px`).
- **Narrow reading/widget widths:** `900px` (`.legal-container`, `.wte-container`, `.booking-section`), `800px` (`.faq-header`), `760px` (`.quiz-wrapper`, `.case-studies-header`, `.results-disclaimer p`), `750px` (`.hero-content`), `720px` (`.funding-checklist-widget`), `700px` (`.documents-header`, `.pricing-intro`, `.page-hero > .container > p`, `.section-title--narrow`), `600px` (`.faq-search-wrapper`, `.practices-intro`), `560px` (`.hero-body`, `.quiz-intro`).
- **Grids:**
  - 2-column: `1fr 1fr` (Documents, Contact), `1.2fr 1fr` (Pricing), `1fr 1.2fr` (Video). `.doc-card--wide` spans `1 / -1` when card count is odd.
  - 3-column: `repeat(3, 1fr)` (Practices, Results Highlights, Case Study 3-column body).
  - 4-column: `repeat(4, 1fr)` (Why Choose).
  - Timeline row: `80px 1fr` (Process steps).
- **Breakpoints (desktop-first `max-width`):**
  - `1240px` — the nav bar hides `.nav-tel` and tightens its gaps (the full row needs about 1200px), down to `1025px`.
  - `1024px` — `.nav-links` hides and `.mobile-toggle` shows (`mobileNavQuery` in `js/nav.js` matches it).
  - `1024px` — 3-col and 4-col grids drop to 2-col (`.practices-grid`, `.why-grid`) or 1-col (`.results-grid`, `.pricing-grid`, `.video-grid`, `.process-step`, `.case-body`, `.about-benefits`). Stacked `.about-benefits` caps at `40em`, matching `.about-lead`.
  - `768px` — `.nav-actions` (phone + CTA) hides; remaining 2-col grids stack to `1fr`; `.calc-input-row`, `.quiz-options`, `.footer-top` stack; `.hero-deco` and `.trust-divider` hide; `.about-credentials` items stack one per line and their middot separators hide.
  - `480px` — `.container` padding `1.15rem`; smaller hero/section title clamps; `min-height: 44px` on buttons; full-width stacked `.next-steps-actions`; compact `.sticky-cta` and `.case-card`.
- **Z-index scale:** `10001` `.skip-link` · `1000` `#nav` · `999` `.sticky-cta` · `500` `.section-subnav` · `1–3` local stacking only.

---

## Do's and Don'ts

- **Do** alternate section backgrounds (`--navy-deep`/`--navy`, `--cream-light`, `--white`, `--cream`) so adjacent bands separate cleanly without extra borders.
- **Do** use `--gold-text` (`#806b3a`) for gold text on light backgrounds, `--gold-text-soft` (`#8d7c50`) for large decorative numerals on `--cream`, and reserve `--gold` (`#c5a55a`) / `--gold-light` (`#d4ba78`) for dark backgrounds, fills, borders, and rules.
- **Do** use `#nav.nav-solid` on any page that opens on a light background (such as `.legal-hero`) so top-of-page nav text passes WCAG contrast.
- **Do** keep inline prose links underlined (`.page-hero p a`, `.breadcrumb-nav a`, `.hero-phone a`, `.faq-no-results a`) rather than relying on color alone.
- **Do** use `--gold` fills strictly for primary conversion actions (`.btn-primary`, `.sticky-cta`, `.btn-booking`, `.pricing-badge`) so the primary action stands out on every screen.
- **Do** keep corners sharp (`0px`) on cards, standard buttons, and inputs; preserve the editorial navy/cream/gold aesthetic.
- **Do** pair Fraunces (`--serif`) headings with Lexend (`--sans`, weight `300`) body copy, and use italic `<em>` inside headings for the single accented phrase (`--gold-light` on dark, `--navy-mid` on light).
- **Do** update `prefers-contrast.css`, `reduced-transparency.css`, and `accessibility.css` whenever adding new translucent surfaces, muted dark-section text, or animations.
- **Don't** add inline `style=""` attributes in HTML or raw hex colors in section CSS; add reusable classes and use `tokens.css` variables.
- **Don't** introduce rounded SaaS cards (`12px`–`16px` radius), heavy drop shadows at rest, bright saturated status hues, or extra font families.
- **Don't** invent new `z-index` tiers outside the documented scale (`1–3`, `500`, `999`, `1000`, `9999`, `10001`).

---

## Agent Prompt Guide

Read this file and [tokens.css](public/css/base/tokens.css) before editing or creating any UI. This is a static, editorial legal site built in plain HTML/CSS/JS with no framework: alternating deep navy (`--navy-deep`/`--navy`) and warm light (`--cream-light`/`--white`/`--cream`) bands, sharp `0px` corners, restrained `1px` borders, Fraunces (`--serif`) display type paired with Lexend (`--sans`) weight `300` body copy, and `--gold` (`#c5a55a`) reserved for primary CTAs and fine hairlines. Never use `--gold` for text on light backgrounds (use `--gold-text` `#806b3a`, or `--gold-text-soft` `#8d7c50` for large numerals on `--cream`), keep prose links underlined, never add inline styles, and ensure new interactive or translucent UI respects `prefers-reduced-motion`, `prefers-contrast: high`, and `prefers-reduced-transparency: reduce`.

---

## Conventions for type sizes and alpha colors

- **Small and body text** uses `0.75rem` / `0.85rem` / `0.95rem` / `1rem`. Do not introduce in-between sizes such as `0.8rem`, `0.875rem` or `0.92rem`. Larger display and heading sizes (`1.05rem`–`4rem`) are intentionally varied.
- **Text and border alphas** on dark surfaces use the `--white-a*` and `--gold-a*` tokens. Muted text on navy should be at least `--white-a50`; lower alphas fail contrast.
- **Raw `rgba()` is acceptable only for one-off overlays and shadows**: frosted nav and subnav glass, hero scrims, `0 … rgba(0, 0, 0, …)` shadows, and the light-gold (`212, 186, 120`) quiz highlights. Do not add tokens for these.

## Open questions

None.
