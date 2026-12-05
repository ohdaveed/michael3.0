# PLAN: site consistency and probate math (2026-12-04)

Branch `fix/site-consistency-and-probate-math`, stacked on PR #143
(`copy/michael-answers-dec-04`, same pages). Do not push to or merge into
`main`. Legal trio (`privacy-policy`, `disclaimer`, `attorney-advertising`)
is read-only: report hits, don't edit.

Decisions (user, 2026-12-04): antislop mode **during**; "Planning with a
parent?" blocks **rewritten** around Living Trust + POA + AHCD (option B);
services `#elder-law` section **removed**; Case Study 01 **keeps $62k
combined**, relabelled as statutory ordinary fees (attorney + executor).

- [x] 1. Elder law gone: services `#elder-law` section, subnav link and its
     CSS removed; footer link is Trust Administration; index and services
     parent blocks rewritten with no elder-law links; FAQ link repointed;
     tests updated. `ELDER_LAW` stays in `product-contract.json` (stable
     cross-system key, reported only).
- [ ] 2. Consultation is remote-only: `MEETING_OPTIONS` reads "phone, Zoom,
     or Microsoft Teams"; no "in person" for consultations on any page;
     site-facts spec enforces it.
- [ ] 3. Hospital/bedside travel ($500 flat, within 10 miles of SF) on
     services, what-to-expect, process, contact, FAQ (+ FAQPage JSON-LD),
     fee taken from `pricing.js`.
- [ ] 4. Probate: FAQ copy + JSON-LD use the §§ 10800/10810 sentence;
     "minimum" wording replaced by "statutory ordinary probate fees";
     calculator shows per-role and combined, notes small-estate threshold
     (≤ $208,850) and court-set fees above $25M; specs cover the six
     checkpoints.
- [ ] 5. Verify: `npm run check`, `npm run test:e2e`, `npm run build`,
     JSON-LD in `dist/` parses, residual-term grep reviewed.

Flagged, not changed: `process.html` Step 4 signing location "Michael's
office or your home" vs the new travel policy.
