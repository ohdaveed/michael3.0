# PLAN — UI must-fix items (#68, #67)

Branch: `fix/ui-must-fix`. Source: the `audit(ui): 2026-12-02` issue (#68) "Must fix" section, plus the invisible button from #67.

- [x] **Hero fade:** "Send a message" and "See probate savings examples" are legible over a dark background at 375×812, 390×844, 1366×768 and 1440×900 (`public/css/components/hero.css`).
- [x] **Horizontal scroll:** the home page `scrollWidth` equals the viewport at 375px; the pricing rows wrap instead of overflowing (`public/css/responsive/general.css`, `public/css/sections/pricing.css`, `public/css/sections/about.css`).
- [x] **Dark-on-dark buttons:** "View All Case Studies" (and any other `.btn-secondary-dark` sitting on a navy band) uses the dark-surface button style and passes 4.5:1.
- [x] **Sticky CTA overlap:** the floating pill is not shown on `contact.html`/`thank-you.html` and does not cover the quiz result's actions.
- [x] **Verify:** `npm run check`, `npm run test:e2e` and `npm run build` pass; screenshots at 375/768/1440 show each fix.

## Notes

- `npm run test:e2e` reuses whatever is listening on `localhost:5173`. On this machine that was another project's server, so the e2e runs above used a scratchpad Playwright config pointed at a second Vite server for this repo (`127.0.0.1:5199`): 46/46 passed. CI starts its own server and is unaffected.
- The 320px overflow had the same root cause as 375px (`1fr` grid minimum), in `.about-grid`, so it was fixed in the same commit.
- Not touched: the "Should fix" and "Nice to have" items in #68.

---

# PLAN — UI should-fix items (#68)

Branch: `fix/ui-should-fix`, stacked on `fix/ui-must-fix` (PR #69) because both touch `responsive/general.css` and `index.html`.

- [x] **Inner H1 weight:** `.page-hero h1` (and any other inner-page H1) computes to `font-weight: 400`, per DESIGN.md "Inner Page H1".
- [x] **Nav underlines:** `.nav-tel` and `.nav-cta` show no text underline at 1440px.
- [x] **Mobile drawer actions:** at ≤768px the open drawer offers "Book a Free Consultation" and the phone number; neither is duplicated at 769–1024px, where the bar already shows them. analytics still reports `link_location: "nav"`.
- [x] **Trust bar:** the four items never wrap 3 + 1 at 1024–1920px, and no divider dangles at a row end.
- [x] **FAQ "Still have questions?" card:** its copy and its button describe the same action; gold fill is used only if that action is booking.
- [x] **Stacked CTAs:** an inner page's closing blocks no longer repeat the same actions; each block has one job.
- [x] **`.btn-booking`:** uppercase like the other CTAs, and on one line at 375px.
- [x] **Verify:** `npm run check`, full e2e and `npm run build` pass; screenshots at 375/768/1440 show each fix.

---

# PLAN — UI nice-to-have items + reply time (#68)

Branch: `fix/ui-nice-to-have`.

- [x] **Reply time:** every visitor-facing "one business day" (contact, faq, index, process, thank-you, what-to-expect) and the lead acknowledgment email's "within 24 hours" (`webhook-server/lib/lead-ack.js`) now say "two business days". The Tally form text lives in Tally and is changed there, not here.
- [x] **Mobile section rhythm:** at ≤480px, section padding is reduced, and gaps between "Why work with Michael" items stay under ~120px at 375px.
- [x] **Case study 02 figure:** the big stat is a figure the Results page already states (three adult children), not the word "Clear", on home and on Results.
- [x] **FAQ search placeholder:** fully visible at 375px.
- [x] **Footer links:** each link's hit area is at least 44px tall on touch-width screens.
- [x] **Verify:** `npm run check`, full e2e, webhook-server tests and `npm run build` pass; screenshots at 375/1440.

---

# PLAN — Update site pricing to Michael's audit comments

Source: Michael's email "Website Audit Report - Comments Michael - FINAL" (pricing section)
and "Summary of Comments - Website Audit Report" (2026-04-19).
Branch (when executed): `fix/pricing-copy`, in its own worktree off `origin/main`
(`git worktree add ../wt-pricing -b fix/pricing-copy origin/main`) — the main worktree has
another session's uncommitted change in `public/css/components/thank-you-hero.css`.

## Tonight (2026-12-02) — no decisions needed

- [x] Draft the four-question email to Michael (Gmail draft, not sent — David sends it).
- [x] Worktree `../wt-pricing` on `fix/pricing-copy`; this plan committed.
- [x] Package price has one source: `public/js/pricing.js` exports it; HTML uses `{{TRUST_PACKAGE_PRICE}}`
      (substituted by `vite.config.js` like `{{BOOKING_URL}}`); `probate-calculator.js` imports it.
      Rendered pages are unchanged ($2,495).
- [x] E2E test asserts the card, calculator, contact, services and FAQ (visible + JSON-LD) all show the same price.
- [x] Pricing note says estate planning is flat-fee; probate and trust administration are quoted after a consultation.
- [ ] `npm run check && npm run test:e2e && npm run build` green; PR open; CI green. Merge waits for David.

## Phase 0 — Decisions for Michael (blocking; one email)

David chose the recommended answers on 2026-12-12 (question list: Claude Doc
"Pricing questions for Michael"). Michael has not confirmed them yet; the
$450 deed fee stays held in PR #193 and the preview pages until he does.

- [x] **D1 Package price:** keep `$2,495` individual / `$3,795` couple (already live). Michael to
      confirm the couple figure, which no note of his records.
- [x] **D2 Individual documents:** answered by Michael 2026-12-04 (Will `$795+`, POA `$395+`,
      AHCD `$250+`, Trust Amendment `$595+`, all in `public/js/pricing.js`). No change.
- [x] **D3 Probate:** keep "Set by statute" with the statutory-fee explainer; no `$3,500+`.
- [x] **D4 Rename:** keep "Complete Living Trust Package". No product-contract change, so Phase 2 is
      not needed.
- [x] **D5 Positioning line:** "Estate Planning, Probate, and Trust Administration"; estate planning
      is the only flat-fee service, probate and trust administration are quoted after a consultation.
- [x] **Extra deeds (PR #193):** `$450` per additional deed, plus county recording fees.

## Phase 1 — Copy edits (after Phase 0)

- [ ] Read `.claude/skills/lehr-law-copy-qa/SKILL.md` before writing any copy.
- [ ] `public/index.html` pricing section: package card (≈L511–514), individual list (≈L625–648),
      pricing note (≈L650) stating estate planning is flat-fee and probate/trust admin are scoped.
- [ ] `public/index.html` calculator label/figure (≈L728–730) and `public/js/probate-calculator.js:56`
      (`trustPackage = 2495`) — same number as the card.
- [ ] `public/contact.html:122`, `public/services.html:115` — price and package name.
- [ ] `public/faq.html:276` **and** its JSON-LD at `:47` — edit together; schema text must match visible text.
- [ ] If D3 = explainer: statutory fee example uses the calculator's math (Probate Code §10810:
      $1M estate → $23,000 to attorney and $23,000 to personal representative), not the email's "$25,000".
- [ ] Do NOT add the audit's "$15K–$50K / 12–18 months" probate claim (auditor's, unsourced).
- [ ] Do NOT touch `public/disclaimer.html:206` without Michael's sign-off (lawyer-approval page).
- [ ] Check each edited page's `<meta name="description">` / `og:description` for stale price/name.

## Phase 2 — Product contract (only if D4 = rename everywhere)

- [ ] Change the `TRUST_PACKAGE` label (code unchanged) in `public/js/product-contract.json` and
      `webhook-server/product-contract.json`; bump `contract_version`; `cmp` the two files.
- [ ] Update `docs/client-pipeline.md` §3 (L123).
- [ ] Update `webhook-server/lib/product-contract.test.js` and `webhook-server/server.test.js` fixtures.
- [ ] Manual, timed with deploy: rename the Tally option (form `ob17lb`) and the SharePoint choice.

## Phase 3 — Verify & ship

- [ ] `npm run check && npm run test:e2e && npm run build` (e2e via the second-port Playwright config
      noted in the previous PLAN.md if :5173 is occupied).
- [ ] If Phase 2 ran: `cd webhook-server && npm test`.
- [ ] `grep -r` `dist/` for the old price(s) and old label → no hits.
- [ ] Playwright screenshots of the pricing section at 375 / 768 / 1440; clean console.
- [ ] PR → CI green → **ask before merge** (merge to `main` deploys to Bluehost) → verify live.

---

# PLAN — One-click consultation approval

Branch: `feat/one-click-approval`. Spec: `docs/superpowers/specs/2026-12-07-one-click-approval-design.md`. Steps: `docs/superpowers/plans/2026-12-07-one-click-approval.md`. Only `webhook-server/` and docs change; merging redeploys Railway with the feature off until four env vars are set.

- [x] **Task 1 — Approval links:** `lib/approval-token.js` signs and verifies `itemId.exp`; edited, expired and malformed links are rejected in tests.
- [x] **Task 2 — Calendly client:** `lib/calendly-api.js` creates a single-use link, retries 429 only, tests green.
- [x] **Task 3 — Pipeline state:** SharePoint item read + `recordBookingLinkSent`; `docs/client-pipeline.md` lists `Booking Link Sent`, `BookingLinkSentAt`, `BookingLinkSentBy`.
- [x] **Task 4 — Client emails:** ack with optional booking link (unchanged without it) and the booking-invite email; copy marked as draft for Michael.
- [x] **Task 5 — Send-once core:** `lib/booking-approval.js`; concurrent approvals send one email; failures record nothing.
- [x] **Task 6 — Approve routes:** GET confirm page sends nothing, POST sends; Approve link in Michael's email; feature off when env is missing.
- [x] **Task 7 — Auto-send:** Jotform requests for exactly the Complete Living Trust Package get one email with the link; every other case falls back to Approve.
- [x] **Task 8 — Verify and PR:** `webhook-server` `npm test` and root `npm run check` green; diff limited to `webhook-server/` and docs; PR opened, not merged.

## Notes

- Before turning it on: add the SharePoint stage and two columns, set `CALENDLY_API_TOKEN`, `CALENDLY_EVENT_TYPE_URI`, `APPROVAL_SIGNING_SECRET`, `PUBLIC_BASE_URL` in Railway, and get Michael's sign-off on both client emails.

---

# PLAN — Client questionnaire and encrypted SSN form

Branch: `docs/client-questionnaire-spec`. Spec: `docs/superpowers/specs/2026-12-07-client-questionnaire-design.md`. Plan: `docs/superpowers/plans/2026-12-07-client-questionnaire.md`. The old questionnaire `263358336012049` no longer exists.

- [x] **Design approved** (2026-12-07), with the defaults: keep the health care agent, no children's SSNs, forms in the account that holds `261987912769074`.
- [ ] **Task 1:** the spec lists which Jotform settings the tools can set and which are by hand; the throwaway test form is deleted.
- [x] **Task 2:** the SSN form exists (`263405216042042`) with its notice live. Jotform's AI refused the SSN fields, so they, the field names, the condition and encryption are on the click list in `docs/jotform-questionnaire-setup.md`.
- [x] **Task 3:** questionnaire pages 1 to 7 are on the live form (`263405479823060`), in spec order. List columns are checked in Task 5.
- [x] **Task 4:** pages 8 to 14 are live in spec order. Conditions, skip, progress bar, total, emails and field names did not take through the tool and are on the click list in `docs/jotform-questionnaire-setup.md`.
- [ ] **Task 5** (blocked until David finishes the click list): prefill, both persona walk-throughs and save-and-resume pass live; the timed run is recorded here; test data is deleted.
- [x] **Task 6:** the questionnaire email links the SSN form when `INTAKE_SSN_FORM_URL` is set, and `npm test` and ESLint pass.
- [ ] **Task 7:** the time estimate, review doc and handoff docs are updated; the PR is open with CI green; merge and Railway settings wait for David.

---

# PLAN — Intake questionnaire webhook

Branch: `feat/intake-questionnaire-webhook`. Spec: `docs/superpowers/specs/2026-12-07-intake-questionnaire-webhook-design.md`. Plan: `docs/superpowers/plans/2026-12-07-intake-questionnaire-webhook.md`. Only `webhook-server/` and docs change; merging redeploys Railway with the route unregistered until `JOTFORM_INTAKE_WEBHOOK_SECRET` is set.

- [x] **Task 1 — `lead_id` prefill:** the questionnaire link carries the pipeline item id, and an item whose `IntakeReceived` just became true sends no second invite.
- [x] **Task 2 — Payload reading:** `normalizeIntakeSubmission` returns `{ leadId, email }` with a non-numeric id treated as absent; `formIdFromUrl` derives the form id from `INTAKE_FORM_URL`.
- [x] **Task 3 — Receipt core:** `lib/intake-receipt.js` sets `IntakeReceived`/`IntakeReceivedAt` inside the injected item lock, is a no-op on duplicate delivery, and reports an unmatched or failed submission to Michael.
- [x] **Task 4 — Route:** `POST /webhooks/jotform-intake` registers only when its secret is set, accepts a 14-page body, and rejects another form's payload.
- [x] **Task 5 — No matching by email:** only a verified token can name a row; a missing, expired or forged one, and a submitted address that does not equal the row's, are emailed to Michael for manual entry. See the spec's 2026-12-07 amendment.
- [x] **Verify:** 339/339 tests pass, `npx eslint webhook-server` and `npm run format:check` clean, diff limited to `webhook-server/`, `docs/` and this file. PR #206 is open; its `webhook-server` and GitGuardian checks passed and the site `check` job was still running at hand-off.

## Notes

- Before turning it on: add the hidden `lead_id` field and the webhook URL to form `263405479823060`, **create the `IntakeReceived` and `IntakeReceivedAt` columns on the Client Pipeline list** (§4.1 lists them; code and README never mention them), and set `JOTFORM_INTAKE_WEBHOOK_SECRET` in Railway.
- Filing into `01 Intake` is deliberately out of scope: Flow E creates the client folder only at `Engaged (Accepted)`, while the questionnaire goes out at `Consult Held`.
- `michael3.0-general-contact` also edits `server.js`. Merge `main` in rather than rebasing.
- The approved design's email fallback was dropped for security, which narrows it: see the spec's 2026-12-07 amendment. `docs/client-pipeline.md` §5 still describes the fallback and is not edited here.
- Set `JOTFORM_INTAKE_WEBHOOK_SECRET` no later than `INTAKE_INVITE_ENABLED`: an invite sent before the secret exists carries no `lead_id`, and its submission becomes a manual entry.
