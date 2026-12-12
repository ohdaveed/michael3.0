# Advance Health Care Directive practice guide — design

Date: 2026-12-12 · Status: awaiting approval

## Intent

Teach visitors what a California Advance Health Care Directive (AHCD) is and how it works, and rank for health-care-directive searches in San Francisco and the Bay Area. Today the AHCD is a $250 standalone service (`ADVANCE_HEALTH_CARE_DIRECTIVE`, `AHCD_PRICE` in `public/js/pricing.js`), but the site gives it only a short `<h3>` on `estate-planning.html`, a homepage card link and a line in the trust package feature list. Nothing on the site is written to rank for it.

## Goals

- Add a practice guide page, `public/advance-health-care-directive.html`, alongside `living-trusts.html`, `probate.html` and `trust-administration.html`.
- Target keywords. Primary: "California advance health care directive". Secondary: "San Francisco advance health care directive attorney", "California medical power of attorney", "health care power of attorney California", "living will California".
- Send readers to the consultation request (`contact.html?service=ADVANCE_HEALTH_CARE_DIRECTIVE#message`).

## Non-goals

- No do-it-yourself form, download or third-party document service (SimplyTrust or similar).
- No POLST or DNR preparation. The page only explains how those differ from an AHCD.
- No changes to webhook-server, the product contract or prices.

## Anti-goals

- Statements of California law that have not been checked against the statute, or that Michael has not approved.
- Medical advice, promised outcomes ("guarantees your wishes are followed"), testimonials or `aggregateRating`.
- A price written into the page. It must come from `{{AHCD_PRICE_DISPLAY}}`.

## Approaches

- **A: a dedicated guide page (chosen).** It is the only option that can rank for its own keywords, and it matches the existing guide pattern.
- B: expand the section on `estate-planning.html`. Rejected because that page targets "estate planning", so added health care copy would not rank.
- C: FAQ entries only. Rejected as too thin for search.

## Content outline (draft first)

1. What an AHCD does: it names a health care agent and records your treatment wishes. California's form combines the older "durable power of attorney for health care" and "living will".
2. Choosing an agent and alternates, and who may not serve.
3. What your wishes can cover: life-sustaining treatment, pain relief, organ donation, choice of primary physician.
4. How it is signed in California: two qualified witnesses or a notary, and the extra witness requirement for skilled nursing facility residents.
5. AHCD, POLST, HIPAA authorization and financial power of attorney compared, briefly.
6. When to review or revoke it, and where to keep copies (including the Secretary of State's Advance Health Care Directive Registry).
7. Price and what is included, with the consultation CTA.
8. FAQ of 4 to 6 questions, also emitted as `FAQPage` JSON-LD.

Every legal claim is checked against the current Probate Code (§4600 et seq., mainly §§4659, 4673 to 4675, 4700 and 4701) on leginfo.legislature.ca.gov, and the section number is cited in the draft.

## Build

1. `docs/page-drafts/advance-health-care-directive.md`, with front matter like `living-trusts.md` (planned_url, seo_title, meta_description, keywords, internal links). This is what Michael approves.
2. After approval, `public/advance-health-care-directive.html`, built from the living-trusts page structure: four includes, canonical, OG/Twitter tags, `LegalService`/`Service` + `FAQPage` + `BreadcrumbList` JSON-LD, and `{{AHCD_PRICE_DISPLAY}}`.
3. `vite.config.js`: add the page to `rollupOptions.input` and `LLMS_PAGE_ORDER`.
4. Inbound links: the `services.html` chooser, the homepage "Just One Document" card, and the AHCD `<h3>` on `estate-planning.html`.
5. Tests: add the page to `accessibility.spec.js` (all built pages), plus any page lists in `services-links`/`site-facts-consistency` specs.

## Delivery

One PR, opened with the draft and kept in draft status until Michael approves the legal statements, as CLAUDE.md requires for statements of law. Site deploy happens on merge to `main` (Bluehost) and needs confirmation first.

## Left to the builder

Exact headings and copy length (aim for about 1,000 to 1,400 words, like the other guides), FAQ selection, and which existing pages link in beyond the three named above.
