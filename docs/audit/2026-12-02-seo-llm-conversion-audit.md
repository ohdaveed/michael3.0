# SEO, LLM-readiness and conversion audit: Michael Lehr (lehr-law.com)

Date: 2026-12-02
Method: four read-only passes (A technical SEO, B AI/LLM literacy, C conversion/UX, D copy/legal/a11y), merged and de-duplicated here. No site files were changed.

Not covered: Workstream E (GA4 and Search Console data) and F (local/off-site). Both need owner access.

## Baseline

| Page     | Perf | A11y | BP  | SEO | LCP  | CLS   |
| -------- | ---- | ---- | --- | --- | ---- | ----- |
| index    | 76   | 100  | 100 | 100 | 6.2s | 0.011 |
| services | 83   | 100  | 100 | 100 | 4.5s | 0     |

Lab, mobile, local, single run. Only these two pages were measured.

- axe-core: 2 distinct moderate findings across 11 pages at 2 viewports (sticky CTA region, FAQ heading order).
- April 2026 audit items P1-8, P1-9, P2-1 (file exists) and P2-4 are all resolved.
- All titles, descriptions, canonicals, OG/Twitter tags and sitemap entries are consistent. No broken internal links.

## Decisions needed from the owner

These block several items below.

1. **Business hours.** JSON-LD says Mon-Sat 09:00-20:00. No visible page states it, and copy says "weekends". Confirm real hours, then show them or remove the schema block.
2. **Case studies.** Are they real matters or composites? How was "$47,000 avoided" calculated? Counsel should review the "Real Families. Real Outcomes." framing.
3. **AI crawler policy.** Recommended: allow all (discoverability is the goal). Training opt-out is the alternative.
4. **sameAs profiles.** Only the State Bar profile is known. Provide any others (Google Business Profile, Avvo, etc.).
5. **Tally form.** Field count and required fields need checking in the Tally admin.
6. **Last-reviewed date** for FAQ and pricing content.

## P0 (accuracy and compliance; fix first)

| Area       | Issue                                                                                                                                                                                          | Fix                                                                                                                                         |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema     | `index.html:81-95` opening hours are not visible anywhere (A, B, D)                                                                                                                            | Decision 1                                                                                                                                  |
| Copy/legal | "Real Families. Real Outcomes." (`index.html` ~359) and `results.html` "Real Results" conflict with "illustrative, anonymized" (D)                                                             | Decision 2; rename to "Illustrative Examples"; add a "how prepared" note                                                                    |
| Copy/legal | "$47,000 avoided" has no stated basis; "12-18+ months" vs FAQ "9-18+" (D)                                                                                                                      | State basis, align timeline                                                                                                                 |
| Copy/legal | "Expert Protection" (`index.html:748`, `process.html:292`, `faq.html:555`) may imply specialization (D)                                                                                        | Reword, e.g. "Careful, Personal Planning". Counsel to confirm                                                                               |
| Copy/legal | No "no attorney-client relationship / don't send confidential info" notice by the contact form (D)                                                                                             | Add a notice linking `disclaimer.html`. Wording is for counsel                                                                              |
| Schema     | `faq.html:37` FAQPage Q1 JSON-LD answer differs from the visible answer (A)                                                                                                                    | Make them identical                                                                                                                         |
| LLM        | `llms.txt` (`vite.config.js:95-99`) omits fees, booking link, email, response time, meeting formats, and Elder Law and Trust Administration services, all of which are visible on the site (B) | Replace `LLMS_INTRO` (draft in the B report; use the imported `BOOKING_URL`); add a build assert that "$2,495" is in the built `index.html` |

## P1

| Area       | Issue                                                                                                                                                                 | Fix                                                                                                |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Perf       | Hero `<h1>` is the LCP element but hidden by `.animate{opacity:0}` until JS runs (`css/base/animations.css:20-25`). Render delay is most of 4.5-6.2s LCP (A)          | Exclude above-the-fold content from `.animate`; defer or self-host fonts; trim Fraunces axes       |
| LLM        | `robots.txt` has no AI-crawler policy (B)                                                                                                                             | Decision 3; emit the named-bot block                                                               |
| LLM        | No `llms-full.txt` (B)                                                                                                                                                | Generate it in `writeBundle`; use FAQ JSON-LD and a pricing constant that is checked at build time |
| Schema     | Attorney entity lacks `sameAs`, `knowsAbout`, `hasOfferCatalog`, `hasCredential`; `@id` has no `/#attorney` form (A, B)                                               | Add real facts only. No ratings                                                                    |
| SEO/social | `og:image` is a square headshot used with `summary_large_image`; no width/height/alt tags (A)                                                                         | Create a 1200x630 image, register in `STATIC_IMAGES`, add tags                                     |
| Conversion | `thank-you.html:107-132` says "calendar below" but there is only a button; it fires `book_consult_click`, counting existing leads as booking intent (C)               | Reword; give it a distinct `link_location`; move the card above the secondary CTA                  |
| Conversion | Calculator link `index.html:735` lacks `#contact` (C)                                                                                                                 | Add anchor                                                                                         |
| Conversion | `services.html` and `contact.html` carry no price anchor (C, D)                                                                                                       | One-line "Complete Living Trust package from $2,495; written fee outline before work begins"       |
| Conversion | Services cards "Estate Planning" and "Wills & POA" have no `?service=` prefill (C)                                                                                    | Add codes if `product-contract.json` has them                                                      |
| Analytics  | Sticky CTA reports `link_location="page"`; no event for the "Send a message" path; `index` missing from scroll-depth `TRACKED_PAGES`; thin e2e coverage (C)           | `data-cta-location` attribute; `data-cta="send-message"`; add index; extend `analytics.spec.js`    |
| Copy       | "Replies within 24 hours" stated flat in 6 places (D)                                                                                                                 | "Usually replies within one business day"                                                          |
| Copy       | "no hidden fees", "zero obligation", unqualified "avoids probate" (D)                                                                                                 | Soften as in the D report                                                                          |
| Copy       | "our office" / "we" on `process.html:149,216` (D)                                                                                                                     | "Michael's office"                                                                                 |
| a11y       | Sticky CTA is outside any landmark (all pages); `faq.html` `.faq-cta > h3` skips a level; `.faq-search-wrapper input:focus{outline:none}` leaves a weak focus cue (D) | Wrap in `<aside aria-label>`; change to h2; remove `outline:none`                                  |

## P2

- FAQ questions are `<button>` text, not headings. Wrap them in a heading, checking `faq.spec.js` first (A, B).
- Add visible "Last reviewed" dates to FAQ, services and pricing, and put them in `llms-full.txt` (B, D).
- `index.html` `.about-photo` needs `width`/`height`/`loading`/`decoding` and a smaller `srcset` variant (A).
- Move `results.html` to `LLMS_OPTIONAL_PAGES` or caveat it (B).
- Sitemap `<lastmod>` (B).
- Contact meta description is 156 characters. FAQ description is short (A).
- Sticky pill overlaps content on mobile and stays hidden on short pages (C).
- Hero sub-line: "Free consultation · Flat-fee plans from $2,495 · Evenings & weekends" (C).
- Add "State Bar #235888 · 20+ years" to the footer, and link the State Bar profile on home and contact (C, D).
- Standardise secondary CTA labels and footer capitalisation (C).
- Orphan CSS: `.video-grid`, `.video-placeholder` (C).
- Nav `aria-label`; remove the deprecated iframe attributes; "FiDi" jargon (D).
- Check Bluehost cache headers for `/assets/*` (A).
- Remove the BreadcrumbList on the noindex thank-you page (A).

## Flag for counsel (do not edit)

- `attorney-advertising.html:216-217`: absolute compliance warranty.
- Pervasive "we/our" voice in `attorney-advertising.html`, `disclaimer.html` and `privacy-policy.html`.
- Whether the homepage should disclose the law school's closure, as `attorney-advertising.html:126` does.
- Cal. RPC 7.1, 7.4 and B&P §6157/6130 references in the D findings are unverified.

## Proposed fix batches

1. **Batch 1 (quick wins, no owner input):** FAQ Q1 JSON-LD match, `LLMS_INTRO` rewrite, `robots.txt`, thank-you copy and tracking, calculator anchor, price anchors, a11y fixes, `data-cta-location`, send-message event, "within one business day" wording.
2. **Batch 2 (after owner decisions):** hours, case-study framing, "Expert" wording, form notice (counsel), `sameAs`, OG image.
3. **Batch 3 (structural):** LCP/animation and font work, `llms-full.txt`, FAQ headings, last-reviewed dates, image `srcset`, analytics e2e.

Guardrails: no testimonials or ratings; no outcome guarantees; legal pages flag-only; `llms.txt` states only what the visible site states; the two `product-contract.json` copies are edited together.
