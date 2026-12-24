# Attorney Review Checklist: Six New SEO Page Drafts

**Prepared for:** Michael Lehr, Attorney at Law (State Bar of California #235888)  
**Scope:** Pre-publication legal, biographical, fee-wording, and compliance review for `docs/page-drafts/*.md` before HTML conversion.  
**Confirmed baseline used in drafts:** Four practice areas only (Estate Planning, Living Trusts, Probate, Trust Administration), complimentary 45-minute consultation (phone, Zoom, or Microsoft Teams; no walk-in initial consultations), Tuesday to Sunday 10 AM to 7 PM, $500 flat bedside travel fee within 10 miles of San Francisco after a phone consult and signed fee agreement, 2026 California statutory figures, and SB 37 / CRPC Rules 7.1 to 7.5 disclosures.

---

## 1. Biographical & E-E-A-T Details Needed for `about.md`

Only verified facts from `public/index.html`, `public/attorney-advertising.html`, and your confirmed firm brief appear in `docs/page-drafts/about.md`. Please supply the missing items marked with `[Editorial Note for Michael]` in `about.md`:

> **Status (2026-12-05): still open.** Sections 2 to 4 are approved; these `about.md` biographical details remain pending and must be supplied before HTML buildout of `about.html`.

- [ ] **Career background (2 to 3 sentences):** What led you into estate planning, living trusts, probate, and trust administration, and any prior practice background you want prospective clients to read.
- [ ] **Personal planning philosophy (2 to 3 sentences):** Your own voice on how you approach client conversations, flat-fee predictability, or guiding families after a death.
- [ ] **Law school wording choice:** `public/index.html` lists `J.D., New College of California School of Law`, whereas `public/attorney-advertising.html` adds `(final graduating class before the law school lost accreditation and closed)`. Confirm which wording you prefer on `about.md`.
- [ ] **Current bar/professional memberships:** `public/attorney-advertising.html` lists `Member, California Lawyers Association`. Confirm whether that membership is current and whether to add specific CLA sections (such as Trusts and Estates) or local Bay Area bar memberships.
- [ ] **Years in practice:** Confirm `over 20 years` (from `index.html` and `attorney-advertising.html`) remains accurate as of late 2026.

---

## 2. Legal, Practice-Scope & Fee Wording Confirmations

### `probate.md`

- [x] **Superior Court county footprint:** Confirm whether you handle probate court matters across all six Bay Area counties (San Francisco, Alameda, Contra Costa, Marin, San Mateo, and Santa Clara) or primarily San Francisco Superior Court plus selected nearby counties.
- [x] **Probate fee explanation & cost advances:** Confirm the phrasing around `statutory ordinary probate fees` under Prob. Code §§ 10800 and 10810, extraordinary fees, and whether clients advance court filing fees ($435+ filing fees, publication, Probate Referee appraisal fees) or how retainer/cost advances are structured.
- [x] **Spousal Property Petitions & Heggstad petitions:** Confirm you want both streamlined alternatives highlighted as currently drafted.

### `trust-administration.md`

- [x] **Preferred trust administration fee wording:** Drafts currently state `consultation required` and note generally that reasonable trustee counsel fees are often payable from trust funds when authorized by the trust and California law. Confirm whether you want hourly billing, flat-fee phases, or `quoted in writing after consultation` stated explicitly.
- [x] **Proposition 19 nuance review:** Review the short Proposition 19 paragraph (primary residence move-in within one year and value-cap limits for parent-child transfers on or after February 16, 2021) to confirm it matches how you explain property tax reassessment rules to successor trustees.
- [x] **Out-of-state trustee wording:** Confirm you want to invite out-of-area successor trustees administering California trusts or California real estate.

### `bay-area-virtual.md`

- [x] **Remote client signing & notarization workflow:** Confirm how remote Bay Area clients typically complete wet-ink signing and California notarization once drafts are approved (for example: client-arranged local notary with your signing instructions, coordinated mobile notary at client cost, or optional post-engagement signing appointment at One Sansome Street).
- [x] **Bedside travel fee scope ($500 within 10 miles of San Francisco):** Confirm whether the $500 flat fee covers Michael's travel time only, or if third-party mobile notary / witness charges (when needed) are billed separately.
- [x] **In-person exception clarity:** Confirm that stating One Sansome Street is for local presence and State Bar compliance (with initial consults strictly remote by phone, Zoom, or Teams) reflects your current operational rule.

### `living-trusts.md` & `estate-planning.md`

- [x] **Trust restatement vs. amendment pricing:** `Trust Amendment ($595+)` is confirmed in `public/js/pricing.js` on `main` (December 2026 fee schedule, #132); `living-trusts.md` explains trust restatement conceptually without quoting a fee. Confirm whether you want a starting fee listed for restatements or keep it quoted upon review.
- [x] **Additional deeds & business assignments:** Confirm whether you want a public starting figure for second/additional California deeds beyond the one included deed, or keep `quoted in writing during or after your consultation`.

---

## 3. SB 37, State Bar & Pre-HTML Alignment Notes

- [x] **SB 37 & CRPC Rules 7.1 to 7.5 compliance check:** Review the bottom disclaimer block on each page (`State Bar of California #235888`, `One Sansome Street, Suite 1400 A1063, San Francisco, CA 94104`, general California legal information only, no outcome predictions, links to `disclaimer.html` and `attorney-advertising.html`).
- [x] **2026 statutory numbers check:** Verify every draft matches the current baseline before HTML buildout:
  - Personal property small-estate affidavit (`Prob. Code §§ 13100-13101`): `$208,850` (40-day wait, excludes real estate)
  - Primary residence petition under AB 2016 (`Prob. Code §§ 13151-13154`): `$750,000` (40-day wait, primary California residence only, formal court petition/notice/hearing)
  - Small-value real property affidavit (`Prob. Code § 13200`): `$69,625`
  - Statutory ordinary probate fees (`Prob. Code §§ 10800 & 10810`): gross appraised value; separate attorney and personal representative tiers (`$250k` = `$8,000` each / `$16,000` combined; `$500k` = `$13,000` each / `$26,000` combined; `$1M` = `$23,000` each / `$46,000` combined; `$1.8M` = `$31,000` each / `$62,000` combined)
  - Trust administration notice (`Prob. Code § 16061.7`): `60 days`
- [x] **Pre-HTML engineering alignment note (for dev phase, not edited in this branch):**
  - When converting these 6 drafts into `public/*.html`, align `vite.config.js` (`GLOBAL_TOKENS`, `rollupOptions.input`, `LLMS_PAGE_ORDER`) and `tests/e2e/site-facts-consistency.spec.js` so the updated remote-first consult policy (`phone, Zoom, or Microsoft Teams` and removal of excluded legacy practice terms and legacy phrasing) is consistent across all pages and E2E checks.
  - Replace hardcoded Calendly URLs and fee figures in HTML with `{{BOOKING_URL}}`, `{{TRUST_PACKAGE_PRICE}}`, `{{CONSULT_MINUTES}}`, `{{REPLY_TIME}}`, etc., per `CLAUDE.md`.
- [x] **Starting prices synced to `main`:** the drafts now use the figures in `public/js/pricing.js` on `origin/main`: package $2,950 ($3,950 for a couple), Will $795+, Power of Attorney $395+, Advance Health Care Directive $250+, Trust Amendment $595+. Re-check them against that file before converting to HTML.

---

## 4. Copy Audit Items Needing Your Input

These come from the antislop copy audit (`anti-slop/audit-001-2026-12-04.md`, issue #144). The drafts keep the current wording until you answer.

- [x] **Plan timeline (#2), `estate-planning.md:94`:** the drafts say "Most standard plans take 3 to 5 weeks from design review to readiness for signing". This figure is not on the live site. Confirm the range, give a different one, or have it removed. **Approved as drafted.**
- [x] **HIPAA wording (#4), `estate-planning.md:61`:** "Federal privacy laws bar doctors from sharing medical updates with family" may overstate HIPAA, which allows some disclosures to family. Proposed: "Federal privacy rules (HIPAA) can stop doctors from sharing medical updates with family." Approve or reword. **Approved; applied.**
- [x] **§ 16061.7 timing wording (#21), `trust-administration.md:38,40,76`:** line 38 says notice is due within 60 days "of the triggering event", while line 76 says "after the settlor's death (or within 60 days of learning of the event that made the trust irrevocable)". Line 40 calls the 120-day contest window "commonly" 120 days. Confirm the wording against §§ 16061.7 and 16061.8, and whether "commonly" should go. **Resolved:** lines 38 and 76 now share one wording (within 60 days after the settlor's death or other event that makes the trust irrevocable, or of learning of that event), and line 40 cites § 16061.8 without "commonly".
- [x] **Consultation wording has changed on `main` since these drafts were written (needs a decision before HTML):**
  - `public/js/consultation.js` on `main` sets `MEETING_OPTIONS` to "phone, Zoom, or Microsoft Teams" (remote only since 2026-12-04; "in person by arrangement" was dropped).
  - #131 changed CTAs to "complimentary consultation" and keeps "Free" only in the homepage hero. Every draft CTA says "Book a Free 45-Minute Consultation".
  - `tests/e2e/site-facts-consistency.spec.js` rejects "remotely" and "in person by arrangement", and any page that names Microsoft Teams must also name phone and Zoom.
  - **Resolved:** drafts now say "complimentary 45-minute consultation" and "Book a Complimentary 45-Minute Consultation", "remotely" is removed, and every page that names Microsoft Teams also names phone and Zoom. "In person by arrangement" was not added because `main` forbids it; the no-walk-in, remote initial consultation policy stays stated.
- [x] **Property tax citation (#22), `living-trusts.md:84`:** "Under California Revenue and Taxation Code rules" names no section. Supply the section you want cited, or keep the general wording. **Approved: keep the general wording.**
