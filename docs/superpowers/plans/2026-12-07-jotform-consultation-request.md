# Jotform Consultation Request Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace self-booking and the Tally contact form with a Jotform consultation request. Each request is relayed to Clio Grow, SharePoint and Michael's inbox, and no page on the site links to Calendly.

**Architecture:** Two PRs. PR 1 (webhook-server, Railway) adds `POST /webhooks/jotform`. It parses Jotform's multipart payload with Node's built-in `Response.formData()` (no new dependency), normalizes it, and hands it to a lead pipeline shared with the Tally route. PR 2 (site, Bluehost) embeds the Jotform iframe on `contact.html#message` and turns every booking CTA into a request CTA. PR 2 starts only once PR 1 is live.

**Tech Stack:** Express 5, zod 4, pino, `node --test` (webhook-server, CommonJS); Vite static site, plain ESM JS, Playwright (site).

**Spec:** `docs/superpowers/specs/2026-12-07-jotform-consultation-request-design.md`

## Global Constraints

- Plain JavaScript only. webhook-server is CommonJS; `public/js/` is ESM.
- No new npm dependencies. Parse multipart with `new Response(buf, { headers }).formData()` (Node 22 undici).
- Never put contact details into a log message string. Log them only under the redacted keys in `lib/logger.js` (`firstName`, `lastName`, `email`, ...). Spouse name is a contact detail: add `spouseName` to the redact list.
- Escape every interpolated value in email HTML with `escapeHtml` from `lib/html.js`.
- Analytics sends codes and locations only (`public/js/analytics.js` header).
- Jotform form ID: `261987912769074`. Webhook secret env var: `JOTFORM_WEBHOOK_SECRET`. Form-ID env var: `JOTFORM_FORM_ID` (default `261987912769074`).
- Hidden field values: `form_source=lehr-law-contact`, `contract_version=2`, `page=<contact|contact-link|contact-noscript>`.
- "How can we help you?" option labels must equal `product-contract.json` labels exactly.
- CTA label: "Request a consultation" (working default; copy goes through `lehr-law-copy-qa`, final wording is Michael's).
- Before any edit, run the repo's concurrent-agent checks (`CLAUDE.md` → Working alongside other agents).
- Merging either PR deploys to production. Ask before each merge, and verify the live artifact afterwards.

## Review Focus

1. **Jotform retries a webhook.** The same `submissionID` arrives twice, and Clio Grow should get one lead. The pipeline sync returns `no-op-duplicate`, and the handler must skip Clio. Test in Task 3.
2. **`JOTFORM_WEBHOOK_SECRET` unset in Railway.** Every request should get 401 and a config error should be logged. The endpoint must not fall open. Test in Task 3.
3. **No valid service selected, or a label not in the contract** (Jotform option renamed later). The lead is still delivered with service `"(not specified)"` and the raw labels kept in the message. Test in Task 2.
4. **A non-multipart, oversized or garbage body** should get a 400/413 JSON response, never a 500 HTML page. Test in Task 3.
5. **Jotform script or iframe blocked in the browser.** The visitor should still be able to reach the hosted form through the fallback link and the noscript link. Test in Task 7.

---

## Part A: webhook-server (PR 1)

**Workspace:** PR #188's branch `feat/tally-clio-grow`, which holds the `submitClioGrowSafely`/`sendClioGrowFailureAlert` extraction this builds on. Its worktree (`.claude/worktrees/tally-clio-grow`) was made by another session. **Get the user's OK before working in it.** Otherwise, remove it only after confirming it has no uncommitted changes, then `git worktree add ../michael3.0-jotform-server feat/tally-clio-grow`. Merge `origin/main` in; do not rebase (the branch is pushed).

### Task 0: Configure the Jotform form (manual, David in the Jotform builder)

No code. Done when a test submission's `rawRequest` (Jotform → Settings → Integrations → Webhooks, or the submission's API view) shows these unique names. Save the sample JSON with the PII replaced as `webhook-server/lib/fixtures/jotform-raw-request.json`.

- [x] Set field unique names (Properties → Advanced → Field Details): `fullName`, `email`, `phoneNumber`, `services`, `spouseName`, `meetingFormat`, `leadSource`, `notes`.
- [x] Rename the "How can we help you?" options to the nine `product-contract.json` labels, in contract order.
- [x] Add hidden fields with unique names `form_source`, `contract_version`, `page`.
- [x] Settings → Thank You Page → redirect to `https://www.lehr-law.com/thank-you.html`.
- [x] Replace the form's share image with `https://www.lehr-law.com/images/og-card.jpg`.

### Task 1: Jotform payload schema

**Files:**

- Modify: `webhook-server/lib/schemas.js` (add schema + export)
- Test: `webhook-server/lib/schemas.test.js`

**Interfaces:**

- Produces: `parseJotformWebhook(fields: Record<string,string>) → { ok: true, data: { formID: string, submissionID: string, rawRequest: object } } | { ok: false, error: string }`. `rawRequest` arrives as a JSON string. The schema parses it, so a non-JSON string is a validation error, not a throw. `z.looseObject` throughout.

- [x] **Step 1: Write failing tests** in `schemas.test.js`:
  - `parseJotformWebhook accepts formID, submissionID and a JSON rawRequest`: `ok === true`, `data.rawRequest.q3_email === "a@b.co"`.
  - `parseJotformWebhook rejects a rawRequest that is not JSON`: `{ formID: "1", submissionID: "2", rawRequest: "{oops" }` → `ok === false`.
  - `parseJotformWebhook rejects a missing submissionID`: `ok === false`.
  - `parseJotformWebhook keeps unknown top-level keys`: `data.pretty` survives.
- [x] **Step 2:** `cd webhook-server && node --test lib/schemas.test.js`. Expect FAIL (`parseJotformWebhook is not a function`).
- [x] **Step 3:** Implement with `z.string().transform` + `JSON.parse` in a try/catch that calls `ctx.addIssue`, piped into `z.looseObject({})`. Export it beside `parseTallyWebhook`.
- [x] **Step 4:** Re-run. Expect PASS.
- [x] **Step 5:** `git commit -m "feat(webhook-server): add Jotform webhook payload schema"`

### Task 2: Normalize a Jotform submission

**Files:**

- Create: `webhook-server/lib/jotform.js`
- Test: `webhook-server/lib/jotform.test.js`
- Fixture: `webhook-server/lib/fixtures/jotform-raw-request.json` (from Task 0)

**Interfaces:**

- Produces: `normalizeJotformSubmission(rawRequest: object) → { firstName, lastName, email, phone, serviceLabels: string[], service: string, spouseName, meetingFormat, leadSource, notes, formSource, contractVersion, page }`. Every value is a string except `serviceLabels`, and a missing value is `""`. Exception: `service` is the first selected label found in `product-contract.json`, or `"(not specified)"` when none matches.
- Key lookup: Jotform prefixes each key with `q<id>_`. Match on the suffix after the first `_` against the unique names from Task 0, so a reordered question (new qid) doesn't break the mapping. `fullName` is `{ first, last }`. `phoneNumber` is `{ full }` or a string. `services` is a string array (or a newline-joined string, so accept both).

- [x] **Step 1: Write failing tests:**
  - `maps the fixture to normalized fields`: assert every field against the fixture's (fake) values. `service` equals the first contract label in the fixture.
  - `matches keys by unique-name suffix regardless of qid`: `{ q99_email: "x@y.z" }` → `email === "x@y.z"`.
  - `service falls back to "(not specified)" when no label is in the contract`: `services: ["Something new"]` → `service === "(not specified)"`, `serviceLabels` deep-equals `["Something new"]`.
  - `missing optional fields become empty strings`: `{}` → `spouseName === ""`, `phone === ""`, `serviceLabels` deep-equals `[]`.
- [x] **Step 2:** `node --test lib/jotform.test.js`. Expect FAIL (module not found).
- [x] **Step 3:** Implement `normalizeJotformSubmission` in `lib/jotform.js`. Read the contract with `require("../product-contract.json")`.
- [x] **Step 4:** Re-run. Expect PASS.
- [x] **Step 5:** `git commit -m "feat(webhook-server): normalize Jotform submissions to lead fields"`

### Task 3: `POST /webhooks/jotform` route

**Files:**

- Modify: `webhook-server/server.js`. Extract the Tally handler's background block (current lines ~550–690) into `processContactLead(lead)`. Add the route and env constants beside `TALLY_FORM_ID`, and a `jotformWebhookSecret` option on `createApp` (default `process.env.JOTFORM_WEBHOOK_SECRET`).
- Modify: `webhook-server/lib/logger.js` (add `spouseName` to `redact`)
- Test: `webhook-server/server.test.js`

**Interfaces:**

- Consumes: `parseJotformWebhook` (Task 1), `normalizeJotformSubmission` (Task 2), the existing `syncPipelineSafely`, `submitClioGrowSafely`, `sendClioGrowFailureAlert`, `pipelineSync.syncTallyMessage`, `buildLeadAckEmail`, `forwardDownstream`.
- Produces: `processContactLead({ log, source: "tally"|"jotform", submissionId, formId, firstName, lastName, email, rawPhone, service, message, page, contractVersion, extraLines: string[], clioSource: string }) → Promise<void>`. It does today's sync → Michael email (+ lead-ack) → Clio (skipped on `no-op-duplicate`) → downstream → failure alert. `extraLines` are appended to Michael's email (text and escaped HTML) and to the Clio message: spouse, meeting format, lead source, the full service list. The Tally route calls it with `extraLines: []`, `clioSource: "Website Contact Form"`. The Jotform route passes `clioSource: "Website Consultation Request"`.
- Route order: `express.raw({ type: "multipart/form-data", limit: "100kb" })` on this route only, so the global `express.json` ignores it. The checks, in order:
  1. secret unset → 401, `log.error` "JOTFORM_WEBHOOK_SECRET not configured"
  2. `req.query.token` fails `crypto.timingSafeEqual` (compare equal-length buffers; a length mismatch counts as failure) → 401
  3. body not parseable as form data → 400
  4. `parseJotformWebhook` fails → 400
  5. `formID !== JOTFORM_FORM_ID` → 400
  6. `formSource !== "lehr-law-contact"` → 400
  7. otherwise respond `200 { ok: true, submissionId }`, then run `processContactLead` in the background.

- [x] **Step 1: Write failing tests** (follow the existing Tally tests' `createApp` + mock pattern; build the multipart body with `new FormData()` and `fetch`):
  - `POST /webhooks/jotform with a valid token syncs, emails Michael and submits to Clio Grow`: 200. `syncTallyMessage` was called with the fixture's email. The Michael email text contains `Meeting format:` and `Spouse/partner:`. `submitLead` was called with `source: "Website Consultation Request"`.
  - `rejects a wrong token with 401` and `rejects every request with 401 when the secret is unset`.
  - `rejects an unknown formID with 400` and `rejects a wrong form_source with 400`.
  - `returns 400 JSON for a non-multipart or malformed body`: send `text/plain` "garbage", expect status 400 and a JSON body.
  - `skips Clio Grow when the pipeline reports no-op-duplicate`: mock `syncTallyMessage` → `{ action: "no-op-duplicate" }`, so `submitLead` is not called.
  - `emails a Clio Grow failure alert with HTML-escaped values`: `submitLead` throws `{ status: 500 }` and spouse name is `<b>x</b>`. The alert email is sent, and no email HTML contains `<b>x</b>` unescaped.
  - Keep every existing `/webhooks/tally` test passing unchanged (regression for the extraction).
- [x] **Step 2:** `node --test server.test.js`. Expect the new tests to FAIL with 404.
- [x] **Step 3:** Extract `processContactLead`, re-point the Tally route at it, then add the Jotform route and the redact key.
- [x] **Step 4:** `npm test` (all lib + server tests). Expect PASS.
- [x] **Step 5:** `git commit -m "feat(webhook-server): accept Jotform consultation requests at /webhooks/jotform"`

### Task 4: Lead acknowledgment stops offering direct booking

**Files:**

- Modify: `webhook-server/lib/lead-ack.js` (drop the `bookingUrl` parameter and the "book directly" paragraph at lines ~39–40 and ~64. Replace it with one line saying Michael will review the request and email next steps. Mark the copy DRAFT pending Michael.)
- Modify: `webhook-server/server.js` (stop passing `bookingUrl`. Remove the `BOOKING_URL` env read if nothing else uses it.)
- Test: `webhook-server/lib/lead-ack.test.js`

- [x] **Step 1: Failing test** `lead-ack email contains no booking link`: `buildLeadAckEmail({ firstName: "A", service: "Will Only" })`. Neither `text` nor `html` matches `/calendly|book a free consultation/i`.
- [x] **Step 2:** `node --test lib/lead-ack.test.js`. Expect FAIL.
- [x] **Step 3:** Edit the copy. Keep the existing `REPLY_TIME` parity test green.
- [x] **Step 4:** `npm test`. Expect PASS.
- [x] **Step 5:** `git commit -m "fix(webhook-server): stop offering direct booking in the lead acknowledgment"`

### Task 5: Docs, PR, deploy and live verification

**Files:** `webhook-server/README.md`, `webhook-server/.env.example`, `docs/webhooks.md` (the endpoint, `JOTFORM_WEBHOOK_SECRET`, `JOTFORM_FORM_ID`, webhook URL format `https://<railway-host>/webhooks/jotform?token=<secret>`).

- [x] Confirm the Jotform plan's monthly submission and Sign caps cover expected volume (David, Jotform → Settings → Usage). Record the numbers in the PR body.
- [x] Update the three docs and commit `docs(webhook-server): document the Jotform webhook`.
- [x] Push. Retitle #188 to `feat(webhook-server): relay Jotform and Tally leads to Clio Grow` and update its body. Run `gh pr checks 188 --watch` until green.
- [x] **Ask before setting** `JOTFORM_WEBHOOK_SECRET` (generated with `openssl rand -hex 32`, never echoed) in Railway. Read it back by presence/length only.
- [x] **Ask before merging** (Railway redeploy). Merge, then `curl -s https://<railway-host>/` → `{"ok":true,...}`.
- [x] Set the Jotform webhook URL (David, by hand). Send one test submission with a test identity. Confirm all three: Railway logs show `submission received` with redacted fields, Michael's inbox gets the notification, and the Clio Grow Lead Inbox shows the lead. Then delete the test lead in Clio Grow.
- [x] Clean up the branch and worktree per `CLAUDE.md`.

---

## Part B: site (PR 2). Start only after Task 5's live check passes

**Workspace:** `git worktree add ../michael3.0-jotform-site -b feat/jotform-consultation-request origin/main`, symlink `node_modules`.

### Task 6: Spike — how the Jotform iframe behaves (throwaway)

- [x] Write a scratch page in the session scratchpad (not the repo) that iframes `https://form.jotform.com/261987912769074`. Open it with Playwright, log every `message` event's `origin` and `data`, submit a test entry, and record:
  1. the height message format (expected `"setHeight:<px>:<formID>"`)
  2. whether the Thank You redirect loads `thank-you.html` **inside** the iframe.
- [x] Append the findings to the bottom of this plan under **Spike findings** and commit them. If (2) is false, stop and bring it back to the user before Task 7.

### Task 7: Embed Jotform on contact.html

**Files:**

- Create: `public/js/jotform-embed.js`
- Delete: `public/js/tally-embed.js`. Modify `public/js/main.js` to import `jotform-embed.js` in its place.
- Modify: `public/contact.html`. Replace the Tally iframe, fallback link and noscript link (lines ~258–320) with a Jotform iframe `data-jotform-src="https://form.jotform.com/261987912769074?form_source=lehr-law-contact&contract_version=2&page=contact"` (class `jotform-frame`), a fallback link (`page=contact-link`) and a noscript link (`page=contact-noscript`). Remove the "Book a consultation" card (~158–200) and the `tally.so` preconnect (line 76). Add a `form.jotform.com` preconnect.
- Modify: `public/.htaccess:44` CSP. Remove `https://tally.so` from `script-src`, `connect-src`, `frame-src` and `form-action`, and `https://calendly.com` from `frame-src`. Add `https://form.jotform.com` and `https://submit.jotform.com` to `frame-src` (the form posts to the submit origin inside the iframe).
- Modify: the CSS that styles `.tally-frame` (find with `grep -rn tally-frame public/css`) → `.jotform-frame`.
- Rewrite: `tests/e2e/send-a-message.spec.js`

**Interfaces:**

- `jotform-embed.js` behavior: it is a no-op unless `iframe[data-jotform-src]:not([src])` exists. It does four things:
  - Sets `src`, adding `services=<label>` when `?service=<code>` maps through `product-contract.json`.
  - Resizes on `message` events from origin `https://form.jotform.com`, using the format found in Task 6.
  - Keeps the keyboard-focus-ring logic from `tally-embed.js`.
  - Detects submission on the iframe `load` event: reading `iframe.contentWindow.location.pathname` throws while cross-origin and succeeds once the frame reaches same-origin `/thank-you.html`. When that happens, send `generate_lead` (`method: "contact_form"`, `event_callback`, `event_timeout: 800`, plus a `setTimeout` 1000 fallback, as today) and then `window.location.assign` the thank-you URL at top level.
- Drop `contact_form_page_view` (Tally-only event). Note its removal in the PR body.

- [x] **Step 1: Rewrite the spec** with failing tests. Route `https://form.jotform.com/**` to a stub page:
  - `embeds the Jotform form with hidden fields and no service prefill by default`: `src` contains `form_source=lehr-law-contact` and `page=contact`, and does not contain `services=`.
  - `translates ?service=WILL_ONLY into services=Will%20Only`.
  - `resizes the iframe on a setHeight message from form.jotform.com and ignores other origins`.
  - `navigates to thank-you.html and fires generate_lead when the frame reaches the thank-you page`: stub the iframe navigating to `/thank-you.html`, assert top-level URL and a `generate_lead` gtag call.
  - `fallback and noscript links point at the hosted Jotform form` (Review Focus 5).
  - `contact page has no Calendly link or booking card`.
- [x] **Step 2:** `npx playwright test tests/e2e/send-a-message.spec.js`. Expect FAIL.
- [x] **Step 3:** Implement the files above.
- [x] **Step 4:** Re-run the spec, then `npx playwright test tests/e2e/accessibility.spec.js`. Expect PASS.
- [x] **Step 5:** `git commit -m "feat(contact): replace the Tally form with the Jotform consultation request"`

### Task 8: Remove self-booking sitewide

**Files:** every file that uses `{{BOOKING_URL}}`: `partials/nav.html`, `partials/sticky-cta.html`, `partials/footer.html`, `index.html`, `services.html`, `process.html`, `what-to-expect.html`, `faq.html`, `estate-planning.html`, `living-trusts.html`, `probate.html`, `trust-administration.html`, `bay-area-virtual.html`, `results.html`, `thank-you.html`, `js/quiz.js`. Also: `js/booking-frame.js` (delete) and its import in `js/main.js`; the homepage booking section (`index.html` ~1041–1100); `css/sections/booking.css` (delete or trim, plus its `@import` in `css/styles.css`); `js/booking-url.js` (delete); the `BOOKING_URL` entry in `vite.config.js` `GLOBAL_TOKENS`; `tests/e2e/booking-calendar.spec.js` (delete); `tests/e2e/consultation-wording.spec.js`, `tests/e2e/sticky-cta.spec.js` and `tests/e2e/navigation.spec.js` where they assert booking; `CLAUDE.md` (Booking URL contract, `booking-url.js` bullet, spec list).

- Every booking CTA becomes `<a href="contact.html#message">Request a consultation</a>`, keeping each element's existing classes and `data-cta` attribute (rename the value `book-consult` → `request-consult`). Where nav and the sticky dock had both "Book" and "Send a message", keep one CTA.
- `thank-you.html`: replace the "Book a Complimentary Consultation" block with a line saying Michael will review and email next steps. The wording goes through copy QA.
- `booking-confirmed.html` and `prep-questionnaire.js` stay unchanged.

- [x] **Step 1: Failing test** in `consultation-wording.spec.js`: `no built page links to calendly.com or says "Book a"`. For each page in the existing page list, assert `a[href*="calendly.com"]` has count 0 and the main text doesn't match `/\bbook (a|your) (free |complimentary )?consult/i`. Exempt `booking-confirmed.html` from the text check.
- [x] **Step 2:** Run it. Expect FAIL on many pages.
- [x] **Step 3:** Make the edits. Run the `lehr-law-copy-qa` checklist and antislop-copywriting over the changed copy.
- [x] **Step 4:** `npm run check && npm run test:e2e && npm run build && node scripts/verify-dist.mjs`. Expect all green, and `grep -rn "calendly.com\|BOOKING_URL" dist public` to print nothing except `booking-confirmed.html` references, if any.
- [x] **Step 5:** `git commit -m "feat(site): replace self-booking CTAs with consultation requests"`

### Task 9: Ship PR 2 and verify live

- [ ] Take Playwright screenshots of `contact.html`, the homepage and one practice page at 390 px and 1280 px, and check the console is clean.
- [ ] Push and open the PR. Its body lists the Michael-approval items: CTA copy, lead-ack copy, acknowledgment text. Run `gh pr checks --watch`.
- [ ] **Ask before merging** (Bluehost deploy). After the deploy, check four things:
  - `curl -sI https://www.lehr-law.com/contact.html` returns 200 and the CSP's `frame-src` contains both `form.jotform.com` and `submit.jotform.com` (`curl -sI https://www.lehr-law.com/contact.html | grep -io "frame-src[^;]*"`). The form posts to `submit.jotform.com` inside the iframe, so without it every submission is blocked.
  - The deployed commit matches the merged SHA.
  - The live form loads.
  - One live test submission lands on `thank-you.html` and reaches Clio Grow and Michael's inbox. Delete the test lead afterwards.
- [ ] Hand-off checklist for David and Michael, out of the repo:
  - Make the Calendly event secret.
  - Create the Clio Grow "good fit" template.
  - Unpublish Tally `4ax92A`.
  - Follow-up PR: remove `/webhooks/tally` once Tally has had no submissions for 14 days.

## Spike findings

Observed 2026-12-07 with Playwright (Chromium), iframing `https://form.jotform.com/261987912769074` and submitting one test entry (`Test Iframe-Spike`, to be deleted).

1. **Height messages:** `postMessage` from origin `https://form.jotform.com`, string data `"setHeight:<px>:261987912769074"`, sent repeatedly while the form lays out (2501 → 2548 px on desktop). A `"formSettled"` string follows the first one. No other message types were seen before submit.
2. **Redirect leaves the iframe.** On submit, Jotform's Thank You redirect navigates the **top window** to `https://www.lehr-law.com/thank-you.html`, not just the frame. The host page and its listeners are gone. `document.referrer` on the thank-you page is `https://submit.jotform.com/`.

**Consequence for Task 7 (ruling):** the planned design (detect the iframe reaching same-origin `/thank-you.html`, fire `generate_lead` on `contact.html`, then navigate) cannot work, because `contact.html` is unloaded by then. Instead:

- Set the Jotform Thank You redirect to `https://www.lehr-law.com/thank-you.html?lead=jotform`.
- A new module `public/js/lead-thanks.js`, imported from `main.js`, runs only on `thank-you.html`. When `?lead=jotform` is present, it sends `generate_lead` (`method: "contact_form"`) once, then strips the parameter with `history.replaceState`, so a reload or a shared link does not count twice.
- `jotform-embed.js` keeps prefill, resize and focus-ring duties, with no submit detection.
- The e2e test visits `thank-you.html?lead=jotform` directly: it asserts one `generate_lead` call and that the URL no longer contains `lead=`. A visit without the parameter fires nothing.
