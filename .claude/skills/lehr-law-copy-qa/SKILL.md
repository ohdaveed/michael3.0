---
name: lehr-law-copy-qa
description: Proofreads and suggests copy for the Michael Lehr estate planning static site (HTML). Use when the user asks to proofread the site, improve web copy, check attorney advertising tone, fix placeholders, align San Francisco naming, or review marketing language across lehr-law pages.
---

# Lehr Law site copy QA

## Scope

All public marketing and legal notice HTML, under `public/`:

- `public/index.html`, `public/services.html`, `public/process.html`, `public/faq.html`, `public/results.html`, `public/contact.html`
- `public/privacy-policy.html`, `public/disclaimer.html`, `public/attorney-advertising.html`

Also check JSON-LD in `public/index.html` (`openingHours`, etc.) for consistency with visible claims. (Do not add `aggregateRating` or on-site client testimonials unless the firm publishes and substantiates them.)

## Voice and tone

- Professional, calm, direct; address the reader as **you** where appropriate.
- Prefer **plain language** for services and process; legal pages stay formal but readable.
- Emphasize **Michael** as the primary attorney; avoid anonymous **we** where it blurs who does the work (use **the firm** or **Michael** intentionally).
- **San Francisco** in body copy and headings; **SF** only where space is tight (e.g. small labels) if already established.

## Attorney advertising and risk

- Do not promise outcomes; past results and case studies stay **illustrative** (align with disclaimer and attorney-advertising pages). The public site does not use client testimonials unless the owner adds them later.
- Avoid absolute claims ("always," "guarantee," "never") unless legally accurate and qualified.
- Pricing: keep **starting at** / **consultation required** language where complexity varies.
- Statutory probate numbers: treat as **general California references**; flag if amounts or thresholds need a legal refresh.

## Legal accuracy

Statements of California law on the practice pages (estate-planning, living-trusts, probate, trust-administration, bay-area-virtual) are where copy goes wrong most. Each item below was a real error on this site.

- **Absolute verbs about the law.** Flag "cannot", "requires", "no rights", "must" and "always" in any sentence about what the law or an institution does. Check the rule before keeping it; soften to "often", "may" or "generally" when practice varies. Example: hospitals routinely consult family without an Advance Health Care Directive, so "hospitals cannot take instructions from a spouse" was wrong.
- **Registered domestic partners.** In California they inherit like spouses under intestacy. Any line about "unmarried partners" having no rights must say "not registered domestic partners".
- **Execution formalities differ by document.** A will needs two witnesses. A deed must be notarized before it can be recorded. A power of attorney needs a notary _or_ two qualified witnesses. A trust itself needs neither by law. Never write one rule for all of them.
- **Michael is a notary public** and notarizes his clients' signings himself. He cannot notarize a document that names him personally (Gov. Code § 8224), such as one naming him as successor trustee. Don't claim remote online notarization.
- **Invented requirements.** Don't give a regulator as the reason for a business choice unless a rule actually requires it. "An office for State Bar compliance" was cut because no rule requires an office.
- **The same fact, stated the same way everywhere.** Thresholds, waiting periods and fees appear on several pages. When one page states a condition (the six-month wait on the § 13200 affidavit), every page that mentions that rule must state it too. Grep `public/*.html` for the figure before signing off.
- **Practice-specific facts are Michael's to supply.** Don't write timelines ("usually 4–9 months"), fee arrangements or outcomes that aren't already on the site. Ask instead.

Changes to statements of law need Michael's review before merge; say so in the PR.

## Checklist (run on each pass)

1. **Placeholders** — No "coming soon," "placeholder," "EXAMPLE," or dev-only map/video copy visible to visitors without a clear client-facing alternative.
2. **Links** — Third-party review/profile URLs must be real; no `EXAMPLE` paths. Until URLs exist, use a documented interim (e.g. Maps search by firm name + address) or remove the link and keep plain text.
3. **Consistency** — Phone, address, email, package price, and hours match across pages, footer, and schema. If ratings or reviews are ever added to the site or schema, they must match substantiated, visible content.
4. **Scannability** — Headings describe content; long credential lines belong on bio/advertising pages if they hurt the homepage. Limits, adapted from Clio's [law firm website content guide](https://www.clio.com/blog/law-firm-website-content/):
   - Sentences at most 25 words. Split at a clause boundary, carry any hedge ("generally", "in most cases") into both halves, and copy figures, § cites and parentheticals exactly.
   - Paragraphs at most 5 sentences; at most 350 words between subheadings.
   - Meta descriptions at most 155 characters **as rendered** (measure `dist/`, where `{{TOKENS}}` are filled in), unique per page, and identical across `description`, `og:description`, `twitter:description` and any JSON-LD `description` that repeats them.
   - Exempt: the "General Legal Information & Attorney Advertising Notice" paragraph and the privacy/disclaimer/attorney-advertising pages, which change only with Michael's approval.
   - A sentence pinned by an e2e spec (travel fee, Medi-Cal, probate figures) or repeated in FAQPage JSON-LD must keep the asserted phrase and change in both places.
5. **Accessibility of language** — Button and CTA text stay action-oriented; FAQ answers stay concise.
   - Keep what clients look for when choosing a lawyer (from Clio's [solo attorney website guide](https://www.clio.com/blog/solo-attorney-website-design/)) one click from the homepage: experience and credentials (`/#about`), the matters Michael handles (`services.html`), what happens and when (`process.html`, `what-to-expect.html`), and cost (starting fees on `services.html`). A copy pass must not remove any of these.
   - The nav stays at seven items or fewer with short labels, with the booking CTA last (top right).
6. **HTML hygiene** — `&` in text/titles escaped as `&amp;` where required.
7. **Spelling** — `npm run spell:check` (cspell, part of `npm run check`). Add a real term such as a place name to `words` in `cspell.json`; never add a misspelling to make the check pass.

## Output format

When asked for a review only:

1. Short summary (tone, strengths).
2. **Issues** grouped: Must fix / Should fix / Nice to have.
3. Concrete **suggested replacement sentences** (not vague "consider shortening").

When asked to edit files:

- Prefer minimal diffs; preserve HTML structure and classes.
- Do not change Web3Forms keys or tracking IDs unless the user asks.

## Inventory notes (maintenance)

- **results.html** — Case studies are anonymized; keep that framing. Do not add testimonial or third-party review blocks without owner approval and substantiation.
- **contact.html** — Keep visitor-safe wording; the unfinished map placeholder was removed (see commit 579d048) — no map section currently exists, so don't reintroduce placeholder text if adding one back.
- **Legal trio** — Privacy, disclaimer, attorney advertising are template-heavy; substantive legal edits need lawyer approval.
