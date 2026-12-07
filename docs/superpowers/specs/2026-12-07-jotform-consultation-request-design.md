# Jotform consultation request replaces self-booking — design

Date: 2026-12-07 · Status: draft, awaiting approval

## Intent

Michael is ending self-booking. A visitor submits a consultation request. The lead lands in Clio Grow, where Michael screens it. If the client is a good fit, Michael sends a "book your meeting" email from a Clio Grow template, and only that email carries the Calendly link.

The request form moves from Tally to Jotform (`form.jotform.com/261987912769074`). Michael wants Jotform for its document signing, and the firm is consolidating tools on it. The intake questionnaire is already a Jotform form (`webhook-server/lib/intake-invite.js`), so this removes Tally from the stack.

## Goals

- No page on lehr-law.com offers direct booking. Every booking CTA becomes a request CTA pointing at `contact.html#message`.
- Every Jotform request reaches Clio Grow's Lead Inbox, plus the existing SharePoint pipeline sync and the alert email to Michael. Today's Tally path does the same.
- The funnel analytics stay intact: GA4 `generate_lead` on submit, then a redirect to `thank-you.html`.
- `?service=<code>` links from `services.html` still preselect "How can we help you?".

## Non-goals

- Automating the "good fit" email. Michael sends it by hand from Clio Grow.
- Jotform Sign and engagement letters. They come later and are out of scope here.
- Changing `booking-confirmed.html` or the prep questionnaire. They still run after an accepted client books.

## Anti-goals (failure even if it "works")

- A request that silently reaches neither Clio Grow nor Michael's inbox.
- A booking path that still works from the site, including one through search results or the footer.
- Contact details showing up in logs or GA4 (see `CLAUDE.md` → webhook-server logging; `analytics.js` header).

## Constraints

- Two PRs, because the blast radius differs (`CLAUDE.md` → "Keep PRs few and whole"):
  1. **webhook-server (Railway):** add a `/webhooks/jotform` handler. Ship it first, so leads have somewhere to go before the form goes live.
  2. **Site (Bluehost):** embed the form, change every CTA, update CSP and tests.
- PR #188 (`feat/tally-clio-grow`, open) extracted `submitClioGrowSafely` / `sendClioGrowFailureAlert`. Repurpose that branch for PR 1 (retitle it, add the Jotform handler on top) rather than stacking a new PR on it. The Tally handler stays until Tally is fully unembedded, then a follow-up removes it.
- Jotform webhooks POST `multipart/form-data` with the answers JSON-encoded in a `rawRequest` field, not JSON. The server's body parser is `express.json` with a raw-body `verify` for Calendly (`CLAUDE.md` → Body parsing). Add multipart parsing only on the Jotform route. Validate the parsed fields with a zod schema in `lib/schemas.js` that stays permissive about extra keys.
- Jotform webhooks are unsigned. Pick an authentication method, such as a secret token in the webhook URL's query string, checked in constant time.
- Product labels in "How can we help you?" must match `product-contract.json` exactly. Today they don't: the Jotform options are worded differently. Either rename the Jotform options or map Jotform labels to contract codes in the handler, and bump `contract_version` if the contract changes.
- The live site runs a CSP from `public/.htaccess:44`. Add `https://form.jotform.com` to `frame-src`. Add `https://cdn.jotfor.ms` to `script-src` only if Jotform's resize handler script is loaded. Check the live headers with `curl -sI` after deploy.
- Plan limits: check the Jotform plan's monthly submission and signing caps before go-live. A past session noted the account is on the free plan.

## Approaches considered

- **A. Keep Tally, add the two missing fields, merge #188.** Least work, but it runs against the decision to consolidate on Jotform. Rejected.
- **B. Jotform embedded on `contact.html`, leads relayed through webhook-server to Clio Grow + SharePoint.** **Chosen.** One form vendor, and the alerting and pipeline sync stay.
- **C. Jotform posting straight to Clio Grow through a built-in integration.** Unconfirmed that one exists. It would also skip the SharePoint pipeline and failure alerts. Rejected.
- **Own page vs. `contact.html`:** a subagent review (2026-12-07) recommended `contact.html#message`. Every CTA already targets it, and a separate page would be thin, near-duplicate content.

## Decided

- The form lives on `contact.html` in the `#message` slot, replacing the Tally iframe and the "Book a consultation" Calendly card.
- Embed with an iframe (not Jotform's JS embed) through a new `public/js/jotform-embed.js` modelled on `tally-embed.js`: `?service=` prefill, keyboard focus ring, fallback when the script is blocked, `generate_lead`, and redirect handling.
- The Jotform form's Thank You setting redirects to `https://www.lehr-law.com/thank-you.html`.
- Booking CTAs change in all 18 files that reference `{{BOOKING_URL}}`, including `partials/nav.html`, `partials/sticky-cta.html`, `partials/footer.html` and `js/quiz.js`. The inline booking frame on `index.html:1094` comes out, along with `booking-calendar.spec.js` and any CSS or JS used only by it.
- The lead acknowledgment email (`webhook-server/lib/lead-ack.js`) drops its "book a free consultation directly" link. Otherwise it would hand every unscreened lead the Calendly URL. Its copy stays DRAFT pending Michael, behind `LEAD_ACK_ENABLED`.
- Copy changes ("book" → "request") go through the `lehr-law-copy-qa` checklist. `consultation-wording.spec.js` is updated to assert the new wording.

## Outside the repo (owner: Michael / David, by hand)

- Make the Calendly event type secret, or switch to single-use links, so the old public URL stops working.
- Create the Clio Grow "good fit — book your meeting" email template with the Calendly link.
- Set the Jotform Thank You redirect and the webhook URL (with its secret).
- Replace the form's `og:image` (`Gemini_Generated_Image…`) with the site's share card.
- Unpublish the Tally form `4ax92A` once the Jotform form is live and verified.

## Left to the builder

- Whether `{{BOOKING_URL}}` and `js/booking-url.js` stay for `booking-confirmed.html`/docs or are removed outright. Remove them if nothing still renders the URL.
- The exact CTA label ("Request a consultation" is the working default) and the sticky-dock layout once it has one CTA instead of two.
- Whether to keep `/webhooks/tally` running for a grace period after cutover.
- The test plan for the new handler: colocated `lib/*.test.js` plus `server.test.js` cases for an accepted submission, a bad secret, malformed `rawRequest`, and a Clio Grow failure → alert email.

## Open for Michael

- Wording of the no-attorney-client-relationship acknowledgment and the CTA copy (attorney advertising).
- Whether the spouse/partner name is collected at request time (conflict screening vs. confidentiality).
- Whether "Lead Source" stays on the form.
