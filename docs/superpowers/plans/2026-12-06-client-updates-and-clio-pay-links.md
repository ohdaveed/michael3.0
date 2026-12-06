# Client Updates and Clio Pay Links Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Engaged clients get a welcome email with their own timeline, short stage notes, and a Pay button for each open Clio invoice on their matter; Michael is told when invoices are paid and when the automation stops working.

**Architecture:** New stage handlers in the existing Flow E stage engine (`webhook-server/lib/stage-engine.js`), a Clio Manage API client, an invoice-event handler fed by both a Clio `bill` webhook and a daily reconciliation sweep, and a `/pay/:token` redirect that mints a one-hour Clio payment link at click time. Everything ships behind `CLIENT_UPDATES_ENABLED` and `CLIO_PAY_LINKS_ENABLED`, both off.

**Tech Stack:** Node 22, CommonJS, Express 5, `express-rate-limit`, pino, `node:test` + `node:assert/strict`, global `fetch`, `node:crypto`. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-06-client-updates-and-clio-pay-links-design.md`

## Global Constraints

- `webhook-server/` is CommonJS (`require` / `module.exports`). No TypeScript. No new npm dependencies.
- Each module `lib/<name>.js` has a colocated `lib/<name>.test.js`; `npm test` runs `node --test lib/*.test.js server.test.js`. Test fakes record calls in a `calls` object, as in `lib/stage-engine.test.js`.
- Logging via `lib/logger.js` with `logger.child({ scope })` only; no `console.*` outside `scripts/`. Never interpolate names, emails, amounts, tokens or URLs into a log message string; never log a `/pay` token or any Clio payment URL.
- Every value interpolated into email HTML goes through `escapeHtml` from `lib/html.js`, including `href` values.
- Client emails: throw on failure, `saveToSentItems: true`, at most once.
- Client copy is DRAFT pending Michael's approval; mark it so in a module comment, as `lib/intake-invite.js` does.
- Pay links: `subject: { type: "Bill", id }` only, never `Contact`; `currency: "USD"`; no `amount`; `duration: 3600`; `redirect_url: "https://www.lehr-law.com/payment-received.html"`.
- Elder Law is not offered: `ELDER_LAW` (and `NOT_SURE_OTHER`) fail the engagement precondition.
- Signing times render in `SigningTimeZone`, default `America/Los_Angeles`.
- Funding next steps link: `https://www.lehr-law.com/services.html#funding-checklist`.
- Commits follow conventional commits and end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. A `ClientBill` whose `matters` spans two matters, each linked to a different pipeline item: neither client may get a button or email for it; Michael is alerted. (Task 9 test `client bill spanning two linked items alerts and sends nothing`.)
2. A signing rescheduled while `Stage` stays `Signing Scheduled`: the client gets one "updated signing details" note, and the engine's own `PreviousStage` write does not trigger another. (Task 8 tests `reschedule sends one update note` and `engine self-write after update note is a no-op`.)
3. A signing time across a DST boundary arriving from Graph in UTC: `2027-03-15T17:00:00Z` renders as 10:00 AM PDT, `2027-01-15T18:00:00Z` as 10:00 AM PST. (Task 4 test `formats signing time in Pacific across DST`.)
4. A `/pay` token whose item's `ClioMatterID` was changed after the email went out, or a tampered token: no Clio link is minted. (Task 6 tests `bill no longer on the item's matter redirects to help` and `tampered token returns 404`.)
5. A crash between recording `Sending` and the mail call: the retry does not resend and tells Michael to check Sent Items. (Task 7 test `sending marker without success does not resend`.)

---

## Task 0: Live-system checks (operator, no code)

These need production credentials and run before Task 13's deploy, not before coding. Record results in the PR description.

- [ ] **Step 1:** In SharePoint, confirm `Client Pipeline` has `ClioMatterID`, `SigningStart`, `SigningEnd`, `SigningTimeZone`, `SigningLocation` (internal names exactly these). Add any missing as Single line of text, except `SigningStart`/`SigningEnd` as Date and Time (include time). Index `ClioMatterID`.
- [ ] **Step 2:** Confirm `Pipeline Activity` has an index on `EventKey`, and that `Outcome` accepts `Success` and `Failed` (all markers in this plan use those two values).
- [ ] **Step 3:** With a test Clio token, confirm: (a) `GET /api/v4/contacts.json?query=<email>&fields=id,name,email_addresses{address}` returns the contact; (b) `GET /api/v4/bills.json?matter_id=<id>&fields=id,number,state,balance,updated_at,matters{id,display_number}` filters by matter; (c) a bill's `updated_at` changes when its `state` changes. If (b) is unsupported, Task 5's `listBillsForMatter` falls back to `GET /api/v4/matters/<id>/bills.json`; if neither exists, page `GET /bills.json?state=awaiting_payment` and filter. The code filters by `matters[].id` client-side in all cases.

## Task 1: Mailer that can throw and file to Sent Items

**Files:** Modify `webhook-server/lib/mailer.js`; Test `webhook-server/lib/mailer.test.js`

**Interfaces:**

- Produces: `mailer.sendEmail({ to, subject, text, html, throwOnError = false, saveToSentItems = false }) → Promise<void>`. Existing callers unchanged.

- [ ] **Step 1: Failing tests** in `mailer.test.js` using a fake `graphClient` whose `graphFetch` records `(path, options)`:
  - `throwOnError rethrows a Graph failure` — `graphFetch` rejects `Object.assign(new Error("boom"), { status: 503 })`; `await assert.rejects(mailer.sendEmail({ ..., throwOnError: true }), { status: 503 })`.
  - `default still swallows failures` — same fake, no flag; `await mailer.sendEmail(...)` resolves.
  - `saveToSentItems is passed through` — `JSON.parse(calls[0].options.body).saveToSentItems === true` when set, `false` by default.
- [ ] **Step 2:** `cd webhook-server && node --test lib/mailer.test.js` → the three new tests FAIL.
- [ ] **Step 3:** Implement: in `catch`, log as today, then `if (throwOnError) throw err`.
- [ ] **Step 4:** `node --test lib/mailer.test.js` → PASS.
- [ ] **Step 5:** Commit `feat(webhook): let client mail throw and file to Sent Items`.

## Task 2: Ledger and SharePoint lookups

**Files:** Modify `webhook-server/lib/pipeline-activity.js`, `webhook-server/lib/sharepoint.js`; Tests alongside.

**Interfaces:**

- Produces (activity): `recordActivity({ pipelineItemId, eventType, eventKey, summary, outcome, errorDetails, actorOrFlow = "stage-engine" })` — omits `PipelineItemLookupId` when `pipelineItemId` is `null`. `countFailedSince(isoTimestamp) → Promise<number>`.
- Produces (sharepoint): `getPipelineItem(itemId) → Promise<item|null>` (404 → `null`); `findItemsByClioMatterId(matterId) → Promise<item[]>`; `listLinkedOpenItems() → Promise<item[]>` (items with `ClioMatterID` set and `Stage` not in `CLOSED_STAGES`, following `@odata.nextLink`). Items are Graph list items: `{ id, createdDateTime, lastModifiedDateTime, webUrl, fields }`.

- [ ] **Step 1: Failing tests:** `recordActivity without an item omits the lookup field`; `actorOrFlow is written when given`; `countFailedSince filters Outcome Failed and EventTimestamp ge` (assert the decoded `$filter` contains `fields/Outcome eq 'Failed'` and `fields/EventTimestamp ge '2026-12-01T00:00:00.000Z'`); `getPipelineItem returns null on 404`; `findItemsByClioMatterId escapes quotes and filters ClioMatterID`; `listLinkedOpenItems follows nextLink and excludes closed stages`.
- [ ] **Step 2:** Run `node --test lib/pipeline-activity.test.js lib/sharepoint.test.js` → new tests FAIL.
- [ ] **Step 3:** Implement following the existing `encodeURIComponent` + `Prefer: HonorNonIndexedQueriesWarningMayFailRandomly` pattern. `getPipelineItem` uses `GET /sites/{site}/lists/{list}/items/{id}?expand=fields`.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(webhook): ledger and pipeline lookups for client updates`.

## Task 3: Client timeline

**Files:** Create `webhook-server/lib/client-timeline.js` + test.

**Interfaces:**

- Produces: `OFFERED_PRODUCTS: Set<string>`; `buildTimeline(productCode, startDate: Date) → { dated: boolean, steps: Array<{ title, detail, from: string|null, to: string|null }> }` with `from`/`to` as `YYYY-MM-DD` in `America/Los_Angeles`, or `null` when `dated` is false. Throws `Error("not offered: <code>")` for codes outside `OFFERED_PRODUCTS`.

DRAFT step table (weeks from `startDate`; Michael approves before launch):

| Products                                                          | Steps (weeks from start)                                                                                                   |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `TRUST_PACKAGE`, `TRUST_AMENDMENT`                                | Design your plan 0–2 · Draft and review 2–5 · Sign 5–6 · Fund your trust 6–10                                              |
| `WILL_ONLY`, `POWER_OF_ATTORNEY`, `ADVANCE_HEALTH_CARE_DIRECTIVE` | Design your plan 0–1 · Draft and review 1–3 · Sign 3–4                                                                     |
| `PROBATE_ADMINISTRATION`, `TRUST_ADMINISTRATION`                  | Undated steps: Gather and inventory assets · Notify heirs and creditors · Manage and pay expenses · Account and distribute |

- [ ] **Step 1: Failing tests:** `trust package dates count from start` (start `2027-01-04` → step 1 `from 2027-01-04 to 2027-01-18`); `will-only has three dated steps`; `probate steps are undated`; `elder law is not offered` (`assert.throws(() => buildTimeline("ELDER_LAW", d), /not offered/)`); `not-sure is not offered`.
- [ ] **Step 2:** `node --test lib/client-timeline.test.js` → FAIL.
- [ ] **Step 3:** Implement; date math in whole days on the Pacific calendar date.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(webhook): per-product client timeline (draft step lengths)`.

## Task 4: Client email builders

**Files:** Create `webhook-server/lib/client-updates.js` + test.

**Interfaces:**

- Consumes: `buildTimeline` (Task 3), `escapeHtml`.
- Produces, each returning `{ subject, text, html }`:
  - `buildWelcomeEmail({ firstName, productLabel, timeline, payButtons })`
  - `buildClientReviewEmail({ firstName, payButtons })`
  - `buildSigningEmail({ firstName, signingStart, signingEnd, signingTimeZone, signingLocation, updated: boolean, payButtons })`
  - `buildSignedEmail({ firstName })` (no pay buttons, ever; links the funding checklist)
  - `buildInvoiceIssuedEmail({ firstName, invoiceNumber, payButton })`
  - `formatSigningTime(isoUtc, timeZone = "America/Los_Angeles") → string`
- `payButtons: Array<{ label: string, url: string }>`; empty means no money is mentioned anywhere in the email.

- [ ] **Step 1: Failing tests:**
  - `formats signing time in Pacific across DST` — `formatSigningTime("2027-03-15T17:00:00Z")` contains `10:00 AM` and `PDT`; `formatSigningTime("2027-01-15T18:00:00Z")` contains `10:00 AM` and `PST`.
  - `no pay buttons means no money words` — for welcome, review and signing emails with `payButtons: []`, neither `text` nor `html` matches `/pay|invoice|balance|\$/i`.
  - `pay button urls are escaped` — a url containing `"` appears as `&quot;` in `html`.
  - `signed email links the funding checklist and has no pay button`.
  - `updated signing email says the details changed` — subject matches `/updated/i`.
  - `welcome email lists every timeline step`, and undated steps render without dates.
  - `greeting falls back without a first name` (`Hello,`).
- [ ] **Step 2:** `node --test lib/client-updates.test.js` → FAIL.
- [ ] **Step 3:** Implement with `Intl.DateTimeFormat("en-US", { timeZone, dateStyle: "full", timeStyle: "short", timeZoneName: "short" })`-equivalent output; layout follows `lib/intake-invite.js`. Copy is DRAFT; no em dashes in client copy.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(webhook): draft client update emails`.

## Task 5: Clio Manage client

**Files:** Create `webhook-server/lib/clio-client.js` + test.

**Interfaces:**

- Produces: `createClioClient({ clientId, clientSecret, refreshToken, fetchImpl = fetch, sleep, baseUrl = "https://app.clio.com" })` returning:
  - `findContactsByEmail(email) → Promise<Array<{ id, name }>>` — exact, case-insensitive match on `email_addresses[].address`, filtered client-side.
  - `listCandidateMatters(contactId) → Promise<Array<{ id, displayNumber, description, status, openDate }>>` — `status` `Open` or `Pending`.
  - `getMatter(matterId)` → same shape.
  - `listBillsForMatter(matterId) → Promise<Bill[]>` — always filtered client-side to bills whose `matters` include `matterId`.
  - `getBill(billId) → Promise<Bill>`, where `Bill = { id, number, state, balance, updatedAt, matterIds: number[] }`.
  - `createBillPayLink({ billId, email, destinationAccountId }) → Promise<{ url, expiresAt }>`.
  - Webhooks: `listWebhooks()`, `createWebhook({ url, model, events, fields, expiresAt })`, `renewWebhook(id, expiresAt)`, `deleteWebhook(id)`.
  - Errors carry `err.status`; one token refresh on 401 then retry once; 429 waits `Retry-After` seconds (max 3 attempts). Token refresh failure throws `err.code = "CLIO_AUTH"`.

- [ ] **Step 1: Failing tests** with a scripted `fetchImpl` and no-op `sleep`: `refreshes when no access token`; `retries once after 401 with a fresh token`; `second 401 throws with status 401`; `refresh failure throws CLIO_AUTH`; `429 honors Retry-After`; `findContactsByEmail ignores fuzzy matches` (search returns `jane@x.com` and `jane.doe@x.com` → only the exact one); `listBillsForMatter drops bills on other matters`; `createBillPayLink sends a Bill subject, USD, 3600s, no amount` (assert body `data.subject = { type: "Bill", id: 7 }`, `!("amount" in data)`).
- [ ] **Step 2:** `node --test lib/clio-client.test.js` → FAIL.
- [ ] **Step 3:** Implement. Token refresh: `POST {baseUrl}/oauth/token`, form-encoded `grant_type=refresh_token`. Endpoints per Task 0 results.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(webhook): Clio Manage API client`.

## Task 6: Pay tokens and the `/pay` redirect

**Files:** Create `webhook-server/lib/pay-redirect.js` + test.

**Interfaces:**

- Consumes: `getPipelineItem` (Task 2), `getBill`, `createBillPayLink` (Task 5).
- Produces: `signPayToken({ itemId, billId }, secret) → string` (base64url `itemId.billId.hmac`, HMAC-SHA256 over `itemId|billId`); `verifyPayToken(token, secret) → { itemId, billId } | null` (constant-time compare); `createPayHandler({ sharepointClient, clioClient, secret, operatingAccountId, siteOrigin = "https://www.lehr-law.com" }) → (req, res) => Promise<void>` for `GET /pay/:token`.
- Redirects: nothing due → `${siteOrigin}/payment-received.html?status=nothing-due`; help → `${siteOrigin}/payment-received.html?status=help`; otherwise 302 to the Clio `url`.

- [ ] **Step 1: Failing tests:** `round-trips a token`; `tampered token returns 404` (and no Clio call); `paid bill redirects to nothing-due`; `zero balance redirects to nothing-due`; `bill no longer on the item's matter redirects to help` (and no link minted); `open bill mints a link and 302s to it`; `Clio error redirects to help`; `the token never reaches a log` (spy on a pino destination; assert no line contains the token).
- [ ] **Step 2:** `node --test lib/pay-redirect.test.js` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(webhook): /pay redirect that mints a Clio link on click`.

## Task 7: Client-email delivery and matter linking

**Files:** Create `webhook-server/lib/client-delivery.js` + test.

**Interfaces:**

- Consumes: mailer (Task 1), activity client (Task 2), Clio client (Task 5), `signPayToken` (Task 6).
- Produces `createClientDelivery({ mailer, activityClient, sharepointClient, clioClient, michaelEmail, payLinks: { enabled, secret, serverOrigin } })` returning:
  - `sendClientEmailOnce({ itemId, eventKey, to, email, copyNote }) → Promise<"sent" | "already-sent" | "uncertain">` — if `${eventKey}|sending` exists without `eventKey` Success → `"uncertain"` and Michael gets "may or may not have gone out, check Sent Items" (once, key `${eventKey}|uncertain`); else records `${eventKey}|sending` (Success), sends with `throwOnError: true, saveToSentItems: true`, then sends Michael `copyNote` (no pay URLs in it).
  - `resolveMatter(item) → Promise<{ matterId: string|null, linkedNow: { displayNumber, description } | null, reason: string|null }>` — spec "Linking a pipeline client to their Clio matter" rules 1–3; writes `ClioMatterID` when auto-linked; candidate matters must have `openDate >= item.createdDateTime` date.
  - `payButtonsFor(item) → Promise<{ buttons: Array<{label,url}>, billKeys: string[], note: string|null }>` — empty unless `payLinks.enabled`; no buttons and a `note` when `findItemsByClioMatterId(matterId)` returns more than one item; otherwise one button per bill on the matter with `state === "awaiting_payment"` and `balance > 0`; `url = ${serverOrigin}/pay/${signPayToken(...)}`; `billKeys` are `clio-bill|<id>|awaiting_payment|<updatedAt>`; Clio errors → no buttons and `note` set.
  - `billEventKey(bill) → string`.

- [ ] **Step 1: Failing tests:** `sending marker without success does not resend`; `success records sending then sends then copies Michael` (order asserted with a shared log); `client send failure throws and records no success`; `copy note contains no /pay url`; `exact single contact with one new matter auto-links and writes ClioMatterID`; `matter opened before the item was created is not a candidate`; `two candidate matters returns a reason and no matter`; `pasted ClioMatterID wins without Clio search`; `pay buttons skip paid and zero-balance bills`; `pay links disabled yields no buttons and no Clio calls`; `two items sharing a ClioMatterID yields no buttons and a note`.
- [ ] **Step 2:** `node --test lib/client-delivery.test.js` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(webhook): at-most-once client delivery and Clio matter linking`.

## Task 8: Stage-engine handlers

**Files:** Modify `webhook-server/lib/stage-engine.js`; Test `webhook-server/lib/stage-engine.test.js`.

**Interfaces:**

- Consumes: `createClientDelivery` (Task 7), email builders (Task 4), `buildTimeline`/`OFFERED_PRODUCTS` (Task 3).
- `createStageEngine` gains options `clientUpdates = { enabled: false, startIso: null }` and `delivery` (from Task 7). Existing `Consult Held` behaviour and tests unchanged.
- Engine rules (spec "Launch safety", "Preconditions", "Signing details"):
  1. `processNotifications` is single-flight: a call during a run sets `rerun` and returns the in-flight promise; the run loops once more if `rerun` was set.
  2. Stages `Engaged (Accepted)`, `Client Review`, `Signing Scheduled`, `Signed & Paid` with `clientUpdates.enabled === false` → return `{ action: "unhandled" }` (no ledger write).
  3. Staleness: `item.lastModifiedDateTime < clientUpdates.startIso` → record Success with summary `pre-dates client updates`, send nothing, advance `PreviousStage`.
  4. Preconditions per the spec table. Missing → return `{ action: "waiting", missing: [...] }` without Success or `PreviousStage` advance; alert Michael once (key `${itemId}|${Stage}|waiting`).
  5. On every `processItem` for an item, if an earlier stage has a `|waiting` record and no Success for that stage key, and the item's `Stage` differs, alert Michael once (key `${itemId}|${earlierStage}|abandoned`) that the email was never sent. Track waiting stages per item in memory and confirm against the ledger; a restart loses only this alert, not correctness.
  6. `Signing Scheduled` event key: `${itemId}|Signing Scheduled|${TimelineVersion ?? 0}|${SigningStart}|${SigningLocation}` (normalized: trimmed, ISO). When `Stage === PreviousStage === "Signing Scheduled"` and that key has no Success but an earlier signing key for the item does, send `buildSigningEmail({ updated: true })`. `SigningStart` in the past → record Success, send nothing.
  7. `Engaged (Accepted)` timeline starts at `max(EngagementDate, today)`.
  8. `Signed & Paid` never includes pay buttons; if `payButtonsFor` finds open bills, Michael's copy note says so.
  9. After a client email with buttons, record each `billKeys` entry as Success.
  10. Michael's copy note names any matter auto-linked for this email (`resolveMatter().linkedNow`: number and description) and any `payButtonsFor().note`.

- [ ] **Step 1: Failing tests:** `client updates disabled leaves new stages unhandled and unrecorded`; `stage change before CLIENT_UPDATES_START records success and sends nothing`; `engaged with unsigned agreement waits and alerts Michael once`; `filling the missing field later sends the welcome`; `moving on while waiting alerts that the welcome was never sent`; `elder law product waits as not offered`; `welcome includes pay buttons and records their bill keys`; `signing in the past sends nothing`; `reschedule sends one update note`; `engine self-write after update note is a no-op`; `signed and paid never shows a pay button and notes the open bill to Michael`; `copy note names an auto-linked matter`; `overlapping processNotifications calls fetch delta twice, not concurrently` (a deferred first `fetchListDelta`; second call during it; assert max in-flight is 1 and calls are 2).
- [ ] **Step 2:** `node --test lib/stage-engine.test.js` → new tests FAIL, existing PASS.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test` → all PASS.
- [ ] **Step 5:** Commit `feat(webhook): client update emails on four pipeline stages`.

## Task 9: Invoice events

**Files:** Create `webhook-server/lib/clio-bill-events.js` + test.

**Interfaces:**

- Consumes: Clio client, sharepoint `findItemsByClioMatterId`, item lock, delivery (Task 7), `buildInvoiceIssuedEmail`.
- Produces: `createBillEventHandler({ clioClient, sharepointClient, itemLock, delivery, activityClient, mailer, michaelEmail, enabled })` → `handleBill(billId, { source: "webhook" | "sweep" }) → Promise<{ action }>` with actions `ignored`, `disabled`, `unmatched`, `ambiguous`, `invoice-sent`, `paid-noticed`, `duplicate`.
- Always `getBill(billId)` first; acts on fetched state only. Event key `billEventKey(bill)` from Task 7. Runs under `itemLock.withItemLock(itemId, ...)`. `enabled === false` → `disabled`, nothing recorded.

- [ ] **Step 1: Failing tests:** `acts on fetched state, not the webhook body`; `awaiting payment sends the invoice email once`; `retry of the same transition is a duplicate`; `reissued bill acts again on a new updatedAt`; `paid notifies Michael and records activity, never the client`; `draft, awaiting approval, void and deleted are ignored`; `unlinked matter is unmatched`; `client bill spanning two linked items alerts and sends nothing`; `two items with one ClioMatterID alerts and sends nothing`; `disabled records nothing`; `bill key already recorded by a stage email is a duplicate`.
- [ ] **Step 2:** `node --test lib/clio-bill-events.test.js` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(webhook): Clio invoice events for pay emails and paid notices`.

## Task 10: Clio webhook lifecycle and endpoint

**Files:** Create `webhook-server/lib/clio-webhooks.js` + test; Modify `webhook-server/server.js`, `webhook-server/server.test.js`.

**Interfaces:**

- Produces: `createClioWebhookManager({ clioClient, webhookUrl, now, windowMs = 60_000 })` with `ensureWebhook() → Promise<{ action: "ok"|"renewed"|"created", id }>`, `acceptHandshake({ secret, webhookId }) → boolean`, `verifySignature(rawBody, signatureHeader) → boolean`, `status() → { id, state, expiresAt, secretKnown, lastEventAt }`, `markEvent()`.
- Rules: spec "Clio webhook lifecycle". Webhook `{ model: "bill", events: ["created","updated"], fields: "id,state,balance,updated_at,matters{id}", expires_at: now + 30 days }`; renew when within 3 days; reuse an `enabled` webhook only if its secret is known; delete only webhooks whose `url === webhookUrl`. A handshake is accepted only inside the window opened by this process's `createWebhook` call, once per webhook id, and only if `webhookId` matches the created id when known.
- `createApp` gains `clio = null` (`{ manager, billEvents }`). `POST /webhooks/clio`: with `X-Hook-Secret` → `acceptHandshake` true ? `200` echoing the header : `401`. Otherwise verify `X-Hook-Signature` over `req.rawBody` (401 on failure), respond `200`, then `billEvents.handleBill(body.data.id, { source: "webhook" })` in the background with errors logged.

- [ ] **Step 1: Failing tests** (`clio-webhooks.test.js`): `creates a webhook when none matches the url`; `reuses an enabled webhook only when its secret is known`; `never deletes webhooks for another url`; `renews within three days of expiry`; `handshake outside the create window is rejected`; `second handshake for the same id is rejected`; `signature verifies with constant-time compare and rejects a forged body`. (`server.test.js`): `clio handshake echoes the secret when accepted`; `clio handshake is 401 when rejected`; `unsigned clio event is 401 and handles nothing`; `signed clio event is 200 and handles the bill id`.
- [ ] **Step 2:** `node --test lib/clio-webhooks.test.js server.test.js` → new tests FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat(webhook): Clio bill webhook with guarded handshake`.

## Task 11: Reconciliation sweep and automation health

**Files:** Create `webhook-server/lib/clio-reconcile.js`, `webhook-server/lib/automation-health.js` + tests.

**Interfaces:**

- `createReconciler({ sharepointClient, clioClient, billEvents, mailer, michaelEmail, activityClient })` → `sweep() → Promise<{ checked, actions }>`: for each `listLinkedOpenItems()` item, `listBillsForMatter`, `handleBill(id, { source: "sweep" })` per bill; paid bills seen on matters with no pipeline item are reported to Michael once per bill (key `clio-bill|<id>|paid-unmatched`).
- `createHealthReporter({ graphSubscriptions, clioManager, activityClient, mailer, michaelEmail, now })` → `weekly()` sends the health email (Graph subscription expiry, Clio webhook state and expiry, last bill event, last stage processed, `countFailedSince(now - 7d)`); `alert(kind, detail)` sends `[ALERT] Automation: <kind>` at most once per kind per 24h.

- [ ] **Step 1: Failing tests:** `sweep runs handleBill for every bill on linked items`; `sweep continues past one item's Clio error and reports it`; `weekly email lists webhook state and failed count`; `alert is sent once per kind per day`; `health email contains no client names or emails`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(webhook): Clio reconciliation sweep and automation health email`.

## Task 12: Server wiring, `/pay` route, authorize script

**Files:** Modify `webhook-server/server.js`, `webhook-server/server.test.js`; Create `webhook-server/scripts/clio-authorize.js`.

**Interfaces:**

- Env: `CLIENT_UPDATES_ENABLED`, `CLIENT_UPDATES_START`, `CLIO_PAY_LINKS_ENABLED`, `PAY_LINK_SECRET`, `CLIO_CLIENT_ID`, `CLIO_CLIENT_SECRET`, `CLIO_REFRESH_TOKEN`, `CLIO_OPERATING_ACCOUNT_ID`, `CLIO_WEBHOOK_URL`, `PUBLIC_SERVER_ORIGIN` (for `/pay` URLs). Pay links are active only when `CLIO_PAY_LINKS_ENABLED === "true"` and every Clio variable plus `PAY_LINK_SECRET` is set; otherwise log one `scope: "clio"` info line naming the missing variable names (never values).
- `GET /pay/:token` mounted with its own limiter (`windowMs: 60_000, limit: 20`), outside `/webhooks`.
- Startup jobs (only when Clio is configured): `manager.ensureWebhook()` and `reconciler.sweep()` on boot, then every 24 h (`.unref()`); `health.weekly()` every 7 days; `CLIO_AUTH` errors and webhook state `suspended` → `health.alert(...)`. Graph `ensureSubscription` failures also call `health.alert("graph-subscription", ...)`.
- `scripts/clio-authorize.js`: reads `CLIO_CLIENT_ID`/`CLIO_CLIENT_SECRET`, starts a local `http` listener on `127.0.0.1:53682`, prints the Clio authorize URL (`https://app.clio.com/oauth/authorize?response_type=code&client_id=...&redirect_uri=http://127.0.0.1:53682/callback`), exchanges the code at `/oauth/token`, prints only the refresh token, and exits.

- [ ] **Step 1: Failing tests** (`server.test.js`): `pay route is rate limited separately from webhooks`; `pay route 404s on a bad token`; `health check stays unlimited`.
- [ ] **Step 2:** `node --test server.test.js` → FAIL.
- [ ] **Step 3:** Implement; `buildDefaultStageEngine` passes `clientUpdates` and `delivery`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat(webhook): wire client updates, Clio jobs and /pay route`.

## Task 13: Payment page and docs

**Files:** Create `public/payment-received.html`; Modify `vite.config.js` (`build.rollupOptions.input`, `NOINDEX_PAGES`), `scripts/verify-dist.mjs` (`NOINDEX_PAGES`), `tests/e2e/accessibility.spec.js` (`PAGES`), `webhook-server/README.md`, `docs/client-pipeline.md`, `CLAUDE.md`.

- [ ] **Step 1: Failing e2e test** `tests/e2e/payment-received.spec.js`: page has `<meta name="robots" content="noindex">`; default copy thanks the client; `?status=nothing-due` shows "nothing is owed on this invoice"; `?status=help` shows the office phone; no `sticky-cta`. Run `npx playwright test tests/e2e/payment-received.spec.js` → FAIL.
- [ ] **Step 2:** Create the page per "Adding a page" in `CLAUDE.md` (four includes minus `sticky-cta`, canonical, OG tags), status text switched by a small ESM module under `public/js/`. Register it in `vite.config.js` and both `NOINDEX_PAGES` lists; add it to the accessibility spec's `PAGES`.
- [ ] **Step 3:** `npm run check && npm run build && npm run test:e2e` → PASS.
- [ ] **Step 4:** Docs: README gets the env table, Michael's Clio setup (spec "Michael's one-time setup"), and a "Client updates deploy checklist": Task 0 results; re-run `PreviousStage = Stage` backfill; set `CLIENT_UPDATES_START` to the deploy time; deploy with both flags off; confirm the Clio webhook is `enabled` in the health email; Michael approves copy and step lengths; turn flags on. `client-pipeline.md` §4.1 lists the signing columns and `ClioMatterID` as built; §9 describes pay links, invoice emails and paid notices. `CLAUDE.md` adds the new `lib/` modules to the webhook-server test list and the new page to the noindex list. Run `npm run check`.
- [ ] **Step 5:** Commit `feat(site): payment-received page` and `docs: client updates and Clio pay links setup`.

## Final verification

- [ ] `cd webhook-server && npm test` → all pass.
- [ ] `npm run check && npm run build && npm run test:e2e` → all pass.
