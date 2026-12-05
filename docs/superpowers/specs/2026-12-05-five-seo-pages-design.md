# Five SEO pages from approved drafts — design

**Status:** approved 2026-12-05. Not committed (per request).

## Intent

Publish the five attorney-approved drafts in `docs/page-drafts/` as indexable inner pages so each practice area (estate planning, living trusts, probate, trust administration) and the Bay Area remote service has its own landing page. `about.md` stays a draft until Michael supplies the Section 1 biography.

## Goals / non-goals

- Goals: the pages match the existing inner-page shell (`services.html`), with build tokens in place of hardcoded facts, SB 37 / CRPC disclosures, valid JSON-LD, and wiring into the build, `llms.txt`, the sitemap and the e2e page lists. They are linked from the footer and `services.html`.
- Non-goals: `about.html`, primary nav changes, copy rewrites beyond token substitution, new CSS components.
- Anti-goals: hardcoded booking URL, prices, consult length or meeting options; the word "Free" in CTAs; "remotely" or "in person by arrangement" (the e2e specs reject these).

## Approaches

1. **Chosen:** hand-authored pages per draft, reusing existing section/CSS classes (`page-hero`, `section-label`, `cta-banner`, `faq` accordion markup, `.no-relationship-note`).
2. Build-time Markdown → HTML: rejected. It adds a dependency and a second authoring path, and the drafts need token substitution and site-specific markup anyway.
3. One shared template partial with slots: rejected. The include plugin only does flat `{{KEY}}` substitution, which is too limited for multi-section bodies.

## Design

- **Shell:** copied from `services.html`. Canonical/OG/Twitter on `https://www.lehr-law.com/<page>.html`; the title and description come from draft front matter. Includes: `head-analytics`, `sticky-cta`, `nav.html?NAV_CLASS_ATTR=…scrolled`, `footer`. `<main id="main" tabindex="-1">`. The hero `h1` relies on the existing CSS-only `.page-hero .animate` fade (`animations.css`). Decorative SVGs (if any) carry `aria-hidden="true" focusable="false"`.
- **Tokens:** `{{BOOKING_URL}}`, `{{CONSULT_MINUTES}}`, `{{MEETING_OPTIONS}}`, `{{TRUST_PACKAGE_PRICE}}`, `{{TRUST_PACKAGE_COUPLE_PRICE}}`, `{{WILL_ONLY_PRICE}}`, `{{POA_PRICE}}`, `{{AHCD_PRICE}}`, `{{TRUST_AMENDMENT_PRICE}}`, `{{TRAVEL_FEE}}`.
- **Disclosures:** a `.no-relationship-note` beside the booking CTA, and the draft's own general-information / attorney-advertising paragraph kept at the end of `main`. The shared footer already carries State Bar #235888 and Attorney Advertising.
- **JSON-LD per page:** a `BreadcrumbList` (Home › Services › Page; Home › Page for bay-area-virtual), a `FAQPage` built from the draft FAQs (text must match visible answers), and a `Service` with `provider: {"@id": "https://www.lehr-law.com/#firm"}` and `areaServed` set to the six counties.
- **Build:** add the 5 pages to `rollupOptions.input`, and add them to `LLMS_PAGE_ORDER` after `services.html`. The sitemap picks them up automatically. `verify-dist.mjs` auto-discovers pages, so it needs no list change.
- **Links:** the footer's practice links point at the new pages, and Quick Links gains "Bay Area Virtual Planning". `services.html` gets "Learn more" links into each page.
- **Tests:** add the 5 paths to the page lists in `accessibility`, `consultation-wording`, `site-facts-consistency`, and the other specs whose lists enumerate all inner pages, where the per-page assertions hold.

## Left to the builder

The exact section-class choice per draft block, and whether a spec's assertion legitimately applies to a new page (adjust the expectation rather than the copy only when the copy is approved).
