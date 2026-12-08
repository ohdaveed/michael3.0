# One-Click Consultation Approval Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Michael approves a consultation request with one click from his new-lead email, which emails the client a single-use Calendly link. Trust-package-only Jotform requests get that link automatically, inside the acknowledgment email.

**Architecture:** A signed, expiring approval URL (item ID only) leads to a GET confirmation page and a POST that does the work. One core module (`lib/booking-approval.js`) owns the send-once logic: lock, re-read the SharePoint item, create the Calendly link, send, record. Both the manual route and the auto rule call it.

**Tech Stack:** Node 22, Express, CommonJS, `node:test`, Microsoft Graph (SharePoint + mail, existing clients), Calendly REST API v2.

**Spec:** `docs/superpowers/specs/2026-12-07-one-click-approval-design.md`

## Global Constraints

- `webhook-server/` is CommonJS (`require` / `module.exports`); no TypeScript; no new npm dependencies (`crypto` and global `fetch` cover it).
- Every module gets a colocated `lib/<name>.test.js`; run from `webhook-server/` with `node --test`.
- Escape every interpolated value in HTML (emails and pages) with `escapeHtml` from `lib/html.js`, including `href` attributes.
- Contact details are never interpolated into log message strings; log them only under the redacted keys in `lib/logger.js`. The booking URL and the approval URL are never logged.
- GET `/approve/:itemId` never sends anything. Only POST sends.
- Auto rule: Jotform source only, `serviceLabels` is exactly one entry equal to the label whose code is `TRUST_PACKAGE` in `product-contract.json`.
- Approval link: `${PUBLIC_BASE_URL}/approve/<itemId>?exp=<unix seconds>&sig=<hex>`, `sig` = HMAC-SHA256(`APPROVAL_SIGNING_SECRET`, `<itemId>.<exp>`), `exp` = now + 30 days.
- Calendly: `POST https://api.calendly.com/scheduling_links` body `{ max_event_count: 1, owner: CALENDLY_EVENT_TYPE_URI, owner_type: "EventType" }`, `Authorization: Bearer CALENDLY_API_TOKEN`; the URL is `resource.booking_url`.
- SharePoint: Stage `Booking Link Sent`; columns `BookingLinkSentAt` (ISO date-time), `BookingLinkSentBy` (`Michael` | `Auto`).
- Feature is off (today's behaviour, byte-for-byte emails) unless all four of `CALENDLY_API_TOKEN`, `CALENDLY_EVENT_TYPE_URI`, `APPROVAL_SIGNING_SECRET`, `PUBLIC_BASE_URL` are set.
- Two refinements to the spec, made while planning (the spec gets updated in Task 7): Calendly calls retry **429 only**, not 5xx, because a retried POST after a 5xx can create a second link (same reasoning as `graph-client.js`). The `/` health response is untouched; the startup `listening` log gains `approvals: <bool>`, matching how `calendlySigning` etc. are reported today.

## Review Focus

1. **Mail scanner opens the Approve link** → nothing is sent and the item is unchanged. Test in Task 6 (`GET does not send`).
2. **Michael double-clicks, or approves a lead that was auto-sent** → exactly one client email, and the second request shows "already sent". Tests in Task 5 (`concurrent sends`) and Task 6 (`second POST`).
3. **Trust package plus another service** (`["Complete Living Trust Package", "Will Only"]`) → no auto-send; the Approve button is shown. Test in Task 7.
4. **Same email matches several open pipeline items** (`flagged-multiple`), or the SharePoint sync failed → no auto-send and no Approve button; the email to Michael says to send the link by hand. Test in Task 7.
5. **Edited or expired approval URL** (changed item ID, changed `exp`, truncated `sig`) → 403 / 410 with no client details on the page. Tests in Task 1 and Task 6.

---

### Task 1: Approval link signing

**Files:**

- Create: `webhook-server/lib/approval-token.js`
- Test: `webhook-server/lib/approval-token.test.js`

**Interfaces:**

- Produces: `createApprovalTokens({ secret, ttlSeconds = 30 * 24 * 3600, now = () => Date.now() })` → `{ sign(itemId) → { exp: number, sig: string }, verify(itemId, exp, sig) → "ok" | "invalid" | "expired" }`. Also `buildApprovalUrl(baseUrl, itemId, { exp, sig }) → string` (strips a trailing `/` from `baseUrl`, URL-encodes `itemId`).

- [ ] **Step 1: Write the failing tests**

Tests (all in `approval-token.test.js`):

- `sign then verify returns ok`
- `verify returns invalid for a different itemId` (sign `"12"`, verify `"13"`)
- `verify returns invalid when exp is edited` (exp + 1)
- `verify returns invalid for a wrong-length or non-hex sig` (`"abc"`, `""`, sig + `"00"`), with no throw
- `verify returns invalid for a token signed with another secret`
- `verify returns expired once now passes exp` (inject `now`)
- `buildApprovalUrl` → `assert.equal(buildApprovalUrl("https://x.up.railway.app/", "12", { exp: 1, sig: "ab" }), "https://x.up.railway.app/approve/12?exp=1&sig=ab")`

- [ ] **Step 2: Run to verify failure**

Run: `cd webhook-server && node --test lib/approval-token.test.js`
Expected: FAIL, `Cannot find module './approval-token'`.

- [ ] **Step 3: Implement**

`crypto.createHmac("sha256", secret).update(`${itemId}.${exp}`).digest("hex")`; compare with `crypto.timingSafeEqual` only after checking the lengths match and the sig matches `/^[0-9a-f]+$/`. Check the signature before checking expiry, so an edited `exp` reads as `invalid`, not `expired`. `exp` is whole seconds.

- [ ] **Step 4: Run to verify pass**

Run: `cd webhook-server && node --test lib/approval-token.test.js` → all pass.

- [ ] **Step 5: Commit**

```bash
git add webhook-server/lib/approval-token.js webhook-server/lib/approval-token.test.js
git commit -m "feat(webhook-server): sign and verify consultation approval links"
```

---

### Task 2: Calendly single-use link client

**Files:**

- Create: `webhook-server/lib/calendly-api.js`
- Test: `webhook-server/lib/calendly-api.test.js`

**Interfaces:**

- Produces: `createCalendlyClient({ token, eventTypeUri, fetchImpl = fetch, sleep = (ms) => new Promise(r => setTimeout(r, ms)), maxAttempts = 3 })` → `{ createSingleUseLink() → Promise<string> }` (the `booking_url`). Errors carry `err.status` (HTTP status, or `undefined` for network errors).

- [ ] **Step 1: Write the failing tests**

- `createSingleUseLink posts the single-use body`: the fake fetch records `(url, init)`; assert `url === "https://api.calendly.com/scheduling_links"`, `init.method === "POST"`, `init.headers.Authorization === "Bearer tok"`, `JSON.parse(init.body)` deep-equals `{ max_event_count: 1, owner: "https://api.calendly.com/event_types/ET1", owner_type: "EventType" }`.
- `returns resource.booking_url`: response `201 { resource: { booking_url: "https://calendly.com/d/abc-123" } }`.
- `retries a 429 honouring Retry-After then succeeds`: first response 429 with `retry-after: 2`, second 201; assert `sleep` was called with `2000` and the result is the URL.
- `does not retry a 500`: one call only, rejects with `err.status === 500`.
- `rejects when booking_url is missing` (201 `{ resource: {} }`).
- `gives up after maxAttempts 429s` with `err.status === 429`.

- [ ] **Step 2: Run to verify failure**

Run: `cd webhook-server && node --test lib/calendly-api.test.js` → FAIL, module not found.

- [ ] **Step 3: Implement** in `lib/calendly-api.js`. Retry 429 only; `Retry-After` seconds, else `1000 * 2 ** attempt` capped at 8000. Never include the token or the response body in an error message.

- [ ] **Step 4: Run to verify pass** → all pass.

- [ ] **Step 5: Commit**

```bash
git add webhook-server/lib/calendly-api.js webhook-server/lib/calendly-api.test.js
git commit -m "feat(webhook-server): create single-use Calendly booking links"
```

---

### Task 3: Read and record booking-link state on the pipeline item

**Files:**

- Modify: `webhook-server/lib/sharepoint.js` (add `getPipelineItem`, export it from the client object)
- Modify: `webhook-server/lib/pipeline-sync.js` (add two methods)
- Test: `webhook-server/lib/sharepoint.test.js`, `webhook-server/lib/pipeline-sync.test.js`
- Modify: `docs/client-pipeline.md` (Stages line §, field table: add `Booking Link Sent`, `BookingLinkSentAt`, `BookingLinkSentBy`)

**Interfaces:**

- Produces (sharepoint client): `getPipelineItem(itemId) → Promise<{ id, fields } | null>`; `GET /sites/{SITE_ID}/lists/{LIST_ID}/items/{itemId}?expand=fields`; returns `null` when `graphFetch` rejects with `err.status === 404`, rethrows anything else.
- Produces (pipelineSync):
  - `getLeadForApproval(itemId) → Promise<null | { itemId, firstName, lastName, email, service, stage, bookingLinkSentAt, bookingLinkSentBy }>` (from `FirstName`, `LastName`, `Email`, `DesiredProductLabel`, `Stage`, `BookingLinkSentAt`, `BookingLinkSentBy`; missing → `""` / `null`).
  - `recordBookingLinkSent(itemId, { by, at }) → Promise<void>`: PATCH `{ BookingLinkSentAt: at, BookingLinkSentBy: by, Stage: "Booking Link Sent" }`, except leave `Stage` out when the current stage is not `New Inquiry` (never move an item backwards; caller passes nothing extra, the method reads the item first).

- [ ] **Step 1: Write the failing tests**

- sharepoint: `getPipelineItem requests the item with fields expanded` (assert path), `getPipelineItem returns null on 404`, `getPipelineItem rethrows a 500`.
- pipeline-sync: `getLeadForApproval maps fields`, `getLeadForApproval returns null for a missing item`, `recordBookingLinkSent sets Stage when item is New Inquiry`, `recordBookingLinkSent leaves Stage alone when item is Consult Scheduled` (assert the PATCH body has no `Stage` key but has both booking fields).

- [ ] **Step 2: Run to verify failure**

Run: `cd webhook-server && node --test lib/sharepoint.test.js lib/pipeline-sync.test.js` → new tests FAIL.

- [ ] **Step 3: Implement** both, following the existing fake-graph-client pattern in those test files.

- [ ] **Step 4: Run to verify pass** → all pass (old tests too).

- [ ] **Step 5: Update `docs/client-pipeline.md`**: add `Booking Link Sent` between `New Inquiry` and `Consult Scheduled` in the Stages line; add the two columns to the field table; add one sentence saying the stage engine has no handler for this stage on purpose.

- [ ] **Step 6: Commit**

```bash
git add webhook-server/lib/sharepoint.js webhook-server/lib/sharepoint.test.js webhook-server/lib/pipeline-sync.js webhook-server/lib/pipeline-sync.test.js docs/client-pipeline.md
git commit -m "feat(webhook-server): read and record booking-link state on pipeline items"
```

---

### Task 4: Client email templates

**Files:**

- Modify: `webhook-server/lib/lead-ack.js`, `webhook-server/lib/lead-ack.test.js`
- Create: `webhook-server/lib/booking-invite.js`, `webhook-server/lib/booking-invite.test.js`

**Interfaces:**

- Produces: `buildLeadAckEmail({ firstName, service, bookingUrl })` → `{ subject, text, html }`; with `bookingUrl` absent, output is identical to today's.
- Produces: `buildBookingInviteEmail({ firstName, bookingUrl })` → `{ subject, text, html }`.

- [ ] **Step 1: Write the failing tests**

- lead-ack: `output without bookingUrl is unchanged` (snapshot today's `{subject,text,html}` for a fixed input _before_ editing the module and assert deep-equal after); `with bookingUrl, text and html contain the URL and not the reply-time promise`; `bookingUrl is escaped in html` (`https://calendly.com/d/a?x=1&y="2"` appears as `&amp;` / `&quot;`). Existing reply-time parity test stays.
- booking-invite: `contains the booking URL in text and an escaped href in html`; `greets by first name, escaped` (`<b>Ann</b>` comes out escaped); `falls back to a neutral greeting when firstName is empty`.

- [ ] **Step 2: Run to verify failure**

Run: `cd webhook-server && node --test lib/lead-ack.test.js lib/booking-invite.test.js` → new tests FAIL.

- [ ] **Step 3: Implement.** Copy is a draft for Michael's sign-off (spec, "Emails"). Booking invite subject: `Book your consultation — Lehr Law`. Ack-with-link: keep the existing subject; replace the reply-time paragraph with one sentence inviting the client to pick a time, then the link as a button-styled anchor in the html and a bare URL line in the text. Reuse the existing ack's html shell; no new styles.

- [ ] **Step 4: Run to verify pass** → all pass.

- [ ] **Step 5: Commit**

```bash
git add webhook-server/lib/lead-ack.js webhook-server/lib/lead-ack.test.js webhook-server/lib/booking-invite.js webhook-server/lib/booking-invite.test.js
git commit -m "feat(webhook-server): add booking-link client emails"
```

---

### Task 5: Send-once core

**Files:**

- Create: `webhook-server/lib/booking-approval.js`
- Test: `webhook-server/lib/booking-approval.test.js`

**Interfaces:**

- Consumes: `pipelineSync.getLeadForApproval`, `pipelineSync.recordBookingLinkSent` (Task 3); `calendly.createSingleUseLink` (Task 2); `mailer.sendEmail({to,subject,text,html}) → {ok}`; `createItemLock().withItemLock` (`lib/pipeline-item-lock.js`).
- Produces: `createBookingApproval({ pipelineSync, calendly, mailer, alertTo, itemLock = createItemLock(), now = () => new Date() })` → `{ sendBookingLink(itemId, { by, buildEmail }) }`, where `by` is `"Michael"` or `"Auto"` and `buildEmail(lead, bookingUrl) → { to, subject, text, html }`. Resolves to one of:
  - `{ status: "sent", lead, sentAt }`
  - `{ status: "already-sent", lead, sentAt, sentBy }`
  - `{ status: "not-found" }`
  - `{ status: "no-email", lead }` (item has no address containing `@`)
  - `{ status: "failed", lead, stage: "calendly" | "email" }` (nothing recorded)

- [ ] **Step 1: Write the failing tests** (fakes for every dependency)

- `sends once and records by + sentAt` (assert `createSingleUseLink` ×1, `sendEmail` ×1 with `to === lead.email`, `recordBookingLinkSent` called with `{ by: "Michael", at: <iso> }`).
- `already-sent when bookingLinkSentAt is set` (no Calendly call, no email).
- `concurrent sends for one item send one email` (`Promise.all` of two calls; one `sent`, one `already-sent`, `sendEmail` ×1; the fake `recordBookingLinkSent` updates the fake item's `bookingLinkSentAt`).
- `not-found for a missing item`, `no-email for an item without an address`.
- `calendly failure returns failed/calendly and records nothing`.
- `email failure ({ ok:false }) returns failed/email and records nothing`.
- `record failure after a sent email still returns sent and emails alertTo an [ALERT] naming the item ID` (alert text contains the item ID, not the client email).

- [ ] **Step 2: Run to verify failure**

Run: `cd webhook-server && node --test lib/booking-approval.test.js` → FAIL, module not found.

- [ ] **Step 3: Implement** inside `withItemLock(itemId, …)`: re-read with `getLeadForApproval`, then check, link, email, record, in that order.

- [ ] **Step 4: Run to verify pass** → all pass.

- [ ] **Step 5: Commit**

```bash
git add webhook-server/lib/booking-approval.js webhook-server/lib/booking-approval.test.js
git commit -m "feat(webhook-server): send each booking link exactly once"
```

---

### Task 6: Approve routes, Approve button, config

**Files:**

- Modify: `webhook-server/server.js` (config constants; `createApp` params; `processContactLead`'s email to Michael; new routes; `listening` log)
- Create: `webhook-server/lib/approval-pages.js`, `webhook-server/lib/approval-pages.test.js` (page HTML builders)
- Modify: `webhook-server/server.test.js`
- Modify: `webhook-server/.env.example`, `webhook-server/README.md` (four variables; the two routes)

**Interfaces:**

- Consumes: Tasks 1, 2, 4, 5.
- Produces: `createApp({ …existing, approval = buildDefaultApproval() })` where `approval` is `null` (feature off) or `{ tokens, baseUrl, bookingApproval }`. `buildDefaultApproval()` returns `null` unless all four env vars are non-empty after `trim()`.
- Produces: `renderConfirmPage({ lead, action })`, `renderResultPage({ title, message })` in `lib/approval-pages.js`, each returning a full HTML document string with `<meta name="robots" content="noindex">`.

- [ ] **Step 1: Write the failing tests**

approval-pages: `confirm page escapes the client's name and service`; `confirm page form posts to the given action`; `pages include robots noindex`.

server.test.js (use a real `createApprovalTokens` with a test secret and a fake `bookingApproval`):

- `GET /approve/:id with a valid sig shows the confirm page and does not send` (fake `sendBookingLink` not called; body contains the escaped name; headers `cache-control: no-store`, `x-robots-tag: noindex`, `referrer-policy: no-referrer`).
- `POST /approve/:id with a valid sig sends with by "Michael"` and renders "sent".
- `second POST shows already sent` (fake returns `already-sent`; body names the date).
- `bad sig → 403`, `expired → 410`; neither body contains the client's name; `sendBookingLink` not called.
- `routes 404 when approval is null`.
- `new-lead email to Michael includes an escaped Approve link when approval is configured and sync created an item`.
- `no Approve link for flagged-multiple or a failed sync; email says to send the link by hand`.
- `with approval null, Michael's email and the ack are byte-identical to before` (compare against the current output captured at the start of this task).

- [ ] **Step 2: Run to verify failure**

Run: `cd webhook-server && node --test lib/approval-pages.test.js server.test.js` → new tests FAIL.

- [ ] **Step 3: Implement.** Routes sit behind `webhookLimiter`; `express.urlencoded` is unnecessary (the POST carries `exp`/`sig` in the query string, the same as GET). The Approve button appears when `approval` is set and `syncResult.action` is `created`, `updated` or `no-op-duplicate`. Add `approvals: Boolean(approval)` to the `listening` log. Document the four variables in `.env.example` (with `openssl rand -hex 32` for the secret) and the routes in the README.

- [ ] **Step 4: Run to verify pass**

Run: `cd webhook-server && npm test` → all pass.

- [ ] **Step 5: Commit**

```bash
git add webhook-server/server.js webhook-server/server.test.js webhook-server/lib/approval-pages.js webhook-server/lib/approval-pages.test.js webhook-server/.env.example webhook-server/README.md
git commit -m "feat(webhook-server): one-click approval from the new-lead email"
```

---

### Task 7: Auto-send for trust-package-only requests

**Files:**

- Modify: `webhook-server/server.js` (Jotform route passes `serviceLabels`; `processContactLead` auto branch)
- Modify: `webhook-server/server.test.js`
- Modify: `docs/superpowers/specs/2026-12-07-one-click-approval-design.md` (record the two refinements from Global Constraints)

**Interfaces:**

- Consumes: `bookingApproval.sendBookingLink(itemId, { by: "Auto", buildEmail })` with `buildEmail = (lead, url) => ({ to: lead.email, ...buildLeadAckEmail({ firstName, service, bookingUrl: url }) })` (Task 4/5).
- Produces: `processContactLead({ …existing, serviceLabels = [] })`.

- [ ] **Step 1: Write the failing tests** (Jotform fixture with `services` overridden)

- `["Complete Living Trust Package"] → one email to the client, containing the booking URL; no plain ack; Michael's email says the link was sent automatically and has no Approve link`.
- `["Complete Living Trust Package", "Will Only"] → plain ack; Approve link for Michael; sendBookingLink not called`.
- `["Will Only"] → plain ack; Approve link`.
- `trust-package-only but sync flagged-multiple → plain ack; no Approve link; "send by hand" line`.
- `trust-package-only but sync throws → plain ack; no auto-send`.
- `trust-package-only and sendBookingLink returns failed → plain ack sent; Michael gets the Approve link plus an alert line`.
- `trust-package-only and already-sent → no second client email; Michael's email says it was already sent`.
- `Tally source with the trust package → no auto-send` (auto rule is Jotform-only).
- `approval null → today's behaviour for a trust-package-only request`.

- [ ] **Step 2: Run to verify failure**

Run: `cd webhook-server && node --test server.test.js` → new tests FAIL.

- [ ] **Step 3: Implement.** The trust-package label is looked up from `product-contract.json` by code `TRUST_PACKAGE`, never written as a string literal. The auto branch runs after the sync and before Michael's email is built, so his email can say what happened. A `failed` result falls back to the plain ack.

- [ ] **Step 4: Run to verify pass**

Run: `cd webhook-server && npm test` → all pass.

- [ ] **Step 5: Update the spec's Calendly and Config sections** with the 429-only retry and the `listening` log flag.

- [ ] **Step 6: Commit**

```bash
git add webhook-server/server.js webhook-server/server.test.js docs/superpowers/specs/2026-12-07-one-click-approval-design.md
git commit -m "feat(webhook-server): auto-send booking links for trust-package-only requests"
```

---

### Task 8: Full verification and PR

- [ ] **Step 1:** `cd webhook-server && npm ci && npm test` → all pass; paste the summary line.
- [ ] **Step 2:** From the repo root: `npm run check` → passes (ESLint covers `webhook-server/`, cspell covers nothing here but `check` must stay green).
- [ ] **Step 3:** `git diff --name-only origin/main...HEAD` lists only `webhook-server/**`, `docs/client-pipeline.md`, `docs/superpowers/**` and `PLAN.md`. Nothing under `public/` (keeps this PR on the Railway blast radius only).
- [ ] **Step 4:** Push `feat/one-click-approval`, open the PR. Its body lists the manual steps before turning the feature on: SharePoint stage + two columns, four Railway variables, Michael's sign-off on the two client emails, and one test request through each path. Merging redeploys Railway with the feature off; ask before merging.
