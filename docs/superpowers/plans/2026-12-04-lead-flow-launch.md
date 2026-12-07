# Lead and Booking Flow Launch Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax. Tasks marked **Owner** need David or Michael and cannot be done from the repo.

**Goal:** A message or booking reaches Michael, the visitor gets a sensible reply, and the site, Tally and Calendly say the same things.

**Where it stands (2026-12-04):** The webhook server is live on Railway (`webhook-server-production-a5dd89ec.up.railway.app`), auto-deploys from `main`, and has every required env var. Tally form `4ax92A` and Calendly (`invitee.created`, `invitee.canceled`) both point at it. Nothing has been proven end to end, and client emails are switched off (`LEAD_ACK_ENABLED`, `INTAKE_INVITE_ENABLED`, `INTAKE_FORM_URL` unset).

**Tracking:** audit issues #70 (forms), #81 (content), #68 (ui), #102 (flow), #88 (DMARC).

## Task 1: Prove the pipeline

- [ ] **Owner:** send one test message through `contact.html` and make one test booking.
- [ ] Read the Railway logs (`webhook-server`, production) and confirm both events arrived and Michael was alerted. Fix anything that did not before moving on.
- [ ] Delete the test booking in Calendly and the test lead in SharePoint.

## Task 2: Turn on client emails

- [ ] **Owner (Michael):** review `docs/michael-email-copy-review.md` and answer its questions. The invite email currently claims encryption that is not on (see Task 5).
- [ ] Apply any copy changes in `webhook-server/lib/lead-ack.js` and `intake-invite.js`; tests stay green.
- [ ] Set `LEAD_ACK_ENABLED`, `INTAKE_INVITE_ENABLED`, `INTAKE_FORM_URL` and `BOOKING_URL` on Railway. Keep `BOOKING_URL` equal to `public/js/booking-url.js`.
- [ ] Re-test: a contact message sends the client acknowledgment.

## Task 3: Make the copy consistent

- [ ] **Owner:** in Tally, change "within 24 hours" to the site's "two business days" (#68, #81).
- [ ] **Owner (Michael):** decide the hours and evenings wording, the urgent-contact path (email, call, or both), and whether the "Real Families. Real Outcomes." headings stand (#81, #68).
- [ ] Apply those answers in one small PR; run the `lehr-law-copy-qa` skill first.
- [ ] **Owner (Michael):** choose the consultation length. Calendly says 30 minutes, the site says 45 (#102). If 30 wins, change `public/js/consultation.js`; the drift spec catches stale copies.
- [ ] Probate duration (#81): note on the results page that the 12 to 18 months figure is one specific case, next to the FAQ's 9 to 18.

## Task 4: Pick one intake path

- [ ] **Owner (Michael):** choose between the documented flow (questionnaire sent after the consultation) and the new Jotform "Step 1" form. Recommendation: the documented flow, since Step 1 asks again for what Tally and Calendly already collect.
- [ ] Remove or unlink the path not chosen. Confirm the Step 1 terms checkbox registers a real mouse click before linking it anywhere (#70).

## Task 5: Encrypt before any real SSN

- [x] **Owner (Michael):** complete Jotform's authentication step (done 2026-12-07). Jotform will not let the form ask for Social Security numbers until it is done. He should already have an email from Jotform asking him to verify; if he cannot find it, check spam, then resend it from the Jotform account.
- [x] ~~Delete the two test submissions in Jotform form `263358336012049`.~~ That form no longer exists (2026-12-07).
- [x] Decided 2026-12-07: the questionnaire stays unencrypted, so clients can save their progress and come back (Jotform's encrypted forms can't). Social Security numbers go in a separate encrypted form. The invite email no longer says "private and encrypted" and points to that form (#70).
- [x] Rebuilt the questionnaire without Social Security number fields: `263405479823060` (2026-12-07).
- [ ] Finish the encrypted form `263405216042042`, then the questionnaire: the by-hand steps in `docs/jotform-questionnaire-setup.md`, including Michael turning on encryption.
- [ ] Set `INTAKE_FORM_URL` and `INTAKE_SSN_FORM_URL` on Railway (David confirms first).
- [ ] Do all of these before Task 2 enables `INTAKE_INVITE_ENABLED`.

## Task 6: DMARC and housekeeping

- [ ] **Due 2026-12-17 (#88):** confirm SPF and DKIM pass for Calendly, Tally, the webhook mailer and Michael's mail. Move DMARC to `p=quarantine` only if all pass.
- [ ] Close #67 (all findings done) and each audit issue as its last item lands.
- [ ] Leave the homepage length and trust-bar position (#102) until GA has booking data.

## Order

Tasks 1 and 3 need only David and can start now. Task 2 waits on Michael's copy review. **Task 5 must finish before Task 2 enables the invite.** Task 6 has a hard date.
