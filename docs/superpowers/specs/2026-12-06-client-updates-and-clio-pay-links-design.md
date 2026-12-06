# Client Updates and Clio Pay Links — Design

**Date:** 2026-12-06
**Branch:** `feat/clio-pipeline`
**Builds on:** `docs/superpowers/specs/2026-07-24-flow-e-stage-engine-design.md` (the stage engine) and `docs/client-pipeline.md` §5, §9.

## Intent

Two customer-experience gaps, chosen by the user (2026-12-06):

1. **Clients don't know where they stand.** Once engaged, nothing tells a client what happens next or roughly when. The pipeline spec calls the welcome email with a personal timeline "the single highest perceived-service moment" and it is unbuilt.
2. **Paying takes effort.** Payment today is "Clio payment link or bring a check", sent by hand.

Success: every engaged client gets a welcome email with their own steps and approximate dates, a short note each time their matter moves forward, and a one-click **Pay your invoice** button whenever an invoice on their matter is open, whether the invoice existed before the stage email or was issued after it. Michael learns when an invoice is paid without checking Clio.

## Facts this design rests on

- **No client trust account.** All Clio payments go to the operating account (`client-pipeline.md` §9, D10 decided 2026-12-06).
- **Each client gets their own Clio invoice.** Michael creates the bills in Clio; this work never creates or edits bills.
- **The Clio account is set up.** Clio Payments must be enabled with the operating account connected (a setup step for Michael, below).
- **The stage engine exists.** `webhook-server/lib/stage-engine.js` reacts to `Stage` changes on the SharePoint `Client Pipeline` list (Graph change notifications → delta fetch → `Stage` vs `PreviousStage` → `EventKey` idempotency against `Pipeline Activity` → per-stage handler → Michael alert on failure). Only `Consult Held` has a handler today. New stage emails are new handlers in `CASE_HANDLERS`, inheriting all of that.
- **Clio Manage API v4** (checked 2026-12-06 against docs.developers.clio.com):
  - OAuth authorization-code flow. Manage **refresh tokens do not expire and are reusable** until revoked; access tokens last 30 days (`expires_in: 2592000`). A 401 means refresh.
  - `POST /api/v4/clio_payments/links` creates a hosted payment link. With `subject: { type: "Contact", id }` it pays that contact's outstanding invoices. Required: `currency` (`USD`), `destination_account` (bank account id), `duration` (seconds, max 90 days). Optional: `amount` (omitted = client may pay up to the full balance), `email_address` (prefill), `redirect_url` (must match a base URL registered in the developer portal). Response carries `url`, `expires_at`.
  - Links are **single-use**; at most 50 × users active and 50 × users created per 24 h. Requires the `clio_payments` OAuth scope.
  - `GET /api/v4/bills?state=awaiting_payment&fields=...balance` gives open invoices and their balances. Bill `state` is `draft`, `awaiting_payment`, `paid` or `void`.
  - Webhooks (`POST /api/v4/webhooks`) support the `bill` model with `created`/`updated`/`deleted` events (Billing + `webhooks` scopes). `fields` doubles as a change filter on `updated`. New webhooks start `pending` until a handshake: Clio POSTs an `X-Hook-Secret` header, the endpoint echoes it in a 200 response. Every delivery carries `X-Hook-Signature`, HMAC-SHA256 of the raw body keyed with that secret (constant-time compare). Webhooks expire after 3 days by default, **31 days max**, renewed by `PATCH expires_at`. Delivery needs a fast 2xx; failures retry with backoff and eventually suspend; `410` disables.
  - Payment links also accept `subject: { type: "Bill", id }` (pays one invoice); this design uses that, never the contact-wide `Contact` subject.
  - From the Bill schema (Context7, Clio OpenAPI): `type` is `MatterBill` or `ClientBill`, and a bill carries a `matters` array, so a bill can span matters. `state` also includes `awaiting_approval` and `deleted`. Fields include `balance`, `due`, `paid`, `paid_at`, `updated_at`, `etag`. Matter `status` is `Pending`, `Open` or `Closed`.
  - Nested fields use `matters{id,display_number}` syntax. Rate limits are per access token, with `X-RateLimit-*` headers and `Retry-After` on 429.
  - Not yet confirmed: whether `GET /bills` filters by matter, and the Clio Manage contact search parameter for an exact email match (Context7 returned only the Clio Grow contact search). Verify against the live API in the plan's first Clio task.

## Goals

1. **Welcome email** on `Engaged (Accepted)`: greeting, the client's steps for their product with approximate date ranges counted from `EngagementDate`, what Michael needs from them next, and the pay button if a balance is due.
2. **Stage notes**, short, one per transition, on `Client Review` (drafts are ready), `Signing Scheduled` (date, time, location, what to bring), and `Signed & Paid` (thank-you plus trust-funding next steps linking the site's funding checklist).
3. **Pay button rule:** any of these stage emails includes a **Pay your invoice** button for each invoice on the client's matter that is `awaiting_payment` at send time. No open invoice, no button, no mention of money. Tied to the invoice, not the stage, so it needs no answer to D8/D9.
4. **Invoice-issued email (user's choice, 2026-12-06):** when an invoice on a linked matter changes to `awaiting_payment`, the client gets a short email with its pay button, once per invoice. This covers invoices Michael issues after the stage email went out; Michael never has to sequence invoice and stage.
5. **Paid notice:** when an invoice on a linked matter changes to `paid`, by any route (our link, Clio's own invoice email, or a payment Michael records), email Michael ("<name>'s invoice #N is paid") and record it in `Pipeline Activity`.
6. **Off by default:** client emails go out only when `CLIENT_UPDATES_ENABLED=true` (after Michael approves the copy); the pay button appears only when `CLIO_PAY_LINKS_ENABLED=true` and the Clio settings are present. Same pattern as `INTAKE_INVITE_ENABLED`.

## Non-goals

- Creating, editing or sending Clio invoices; Michael does that in Clio.
- The full engagement gate, `MatterID`, client-folder cloning, `Product Playbooks`/`Matter Tasks` lists, calendar events, T-3/T-1 signing reminders, e-signature (`Fee Agreement Sent`), 30/60-day funding check-ins. All remain in the stage-engine spec's later phases.
- Setting `Signed & Paid` or any payment-status column automatically. `Signed & Paid` stays Michael-asserted (§9); the payment notice informs him, it doesn't move the stage.
- A dated timeline for **Probate Administration** and **Trust Administration**: court- and asset-driven, months long, not a fixed step list. Those clients get the welcome email with the steps listed and no dates.
- Website (`public/`) changes, except the post-payment landing page below.
- **Elder Law.** No longer offered (user, 2026-12-06). `ELDER_LAW` gets no timeline and no copy; an item that somehow carries it fails the engagement precondition like an unknown code. Removing it from `product-contract.json` is separate work.

## Anti-goals (a failure even if it "works")

- A client receives a pay link, name, or amount belonging to someone else.
- A client engaged or signed before this ships receives a welcome or signing email for it.
- A forged webhook makes Michael believe an invoice is paid, or makes the server email a client.
- A client gets the same email twice, or an email asking for payment when nothing is owed.
- Unapproved client copy reaches a client.
- A payment link URL, client name, email or amount appears in a log line (`CLAUDE.md` logging rules; the link is a bearer credential to pay).
- A Clio outage blocks the stage email entirely: the email still goes, without the button, and Michael is told.

## Approaches considered

- **A. Explain the invoice, no link.** Emails say when Clio's invoice is coming. Nothing new to build on the Clio side; pay button stays in Clio's own email.
- **B. Michael pastes each invoice's pay link into a SharePoint column.** Link sits in our email, but a manual copy step per invoice and a risk of a stale or wrong link reaching a client.
- **C. Fetch a pay link from Clio's API at send time (chosen by the user).** Most seamless; also makes payments visible to the pipeline. Costs a Clio OAuth app, a matter-matching step, and a webhook endpoint.

Within C, for an invoice issued after the stage email: **(a)** Michael always issues the invoice before moving the stage, or **(b)** a separate email goes out whenever an invoice is issued. **User chose (b)**: a forgotten step should never cost a client the button.

Matching key: the reviewer showed a contact-wide link is unsafe (couples billed under a joint or spouse contact; old balances on closed matters). The design keys on the **matter** (`ClioMatterID`, already planned in `client-pipeline.md` §4.1/§9). The user confirmed Michael adds clients in Clio and should not need a manual matter step, so the server finds the matter itself and asks Michael only when it can't tell.

## Design

### Components (all in `webhook-server/`, CommonJS, colocated `node:test` tests)

- **`lib/clio-client.js`** — Clio Manage API client. Holds `CLIO_CLIENT_ID`, `CLIO_CLIENT_SECRET`, `CLIO_REFRESH_TOKEN`; caches the access token in memory, refreshes when missing and on 401 (one retry). Exposes `findContactsByEmail(email)`, `listOpenMatters(contactId)`, `listOpenBills(matterId)`, `getBill(billId)`, `createBillPayLink({ billId, email })`, and webhook create/list/renew/delete. Same error shape as `graphFetch` (`err.status`); retries 429 honoring `Retry-After`.
- **`lib/clio-webhooks.js`** — keeps one `bill` webhook (`events: ["updated"]`, `fields` including `id,state,matter`) alive: on startup, delete this app's existing webhooks and create a fresh one, capturing the handshake secret in memory (so a restart never leaves a secret it can't verify with); renew daily before the 31-day expiry. Mirrors `lib/subscriptions.js` for Graph.
- **`lib/client-timeline.js`** — pure function `buildTimeline(productCode, engagementDate)` → ordered steps `{ title, detail, from, to }` (dates or `null` for administration products). Step lengths come from a table in the module, seeded from `public/process.html` (Design your plan 1–2 weeks, Draft & review 2–3 weeks, then signing) and **marked DRAFT for Michael** per product.
- **`lib/client-updates.js`** — builds each client email (`subject`, `text`, `html`) from the item fields, the timeline, and an optional `payLink`. All interpolated values go through `escapeHtml` (`lib/html.js`). Copy marked DRAFT.
- **`lib/stage-engine.js`** — new handlers for `Engaged (Accepted)`, `Client Review`, `Signing Scheduled`, `Signed & Paid`. Each: check its preconditions (below), resolve pay links, send the client email, send Michael a one-line copy notice. Existing idempotency, failure alert and `PreviousStage` advance apply unchanged.
- **`server.js`** — `POST /webhooks/clio`: answer the handshake (echo `X-Hook-Secret`); verify `X-Hook-Signature` over the raw body (kept as a string, as for Calendly); ack 200 fast and process asynchronously, as the Graph endpoint does. Plus wiring and env flags.
- **`scripts/clio-authorize.js`** — operator CLI (console allowed, like the other `scripts/`) that runs the one-time OAuth consent locally and prints the refresh token for Michael to store as a Railway variable.
- **`lib/pay-redirect.js`** — `GET /pay/:token` (see Pay buttons).
- **`lib/clio-reconcile.js`** — the daily and startup sweep; **`lib/automation-health.js`** — the weekly health email.
- **`public/payment-received.html`** — `noindex` page Clio redirects to after payment (registered as the `redirect_url` base), with a `status=nothing-due` variant. Follows "Adding a page" in `CLAUDE.md` including `NOINDEX_PAGES`.

### Linking a pipeline client to their Clio matter

1. If the item has `ClioMatterID`, use it.
2. Otherwise find Clio contacts whose email addresses **exactly** equal the item's `Email` (case-insensitive; Clio's search is fuzzy, so filter the results). Exactly one contact with exactly one `Open` or `Pending` matter **opened on or after the pipeline item was created** → write that matter's id to `ClioMatterID` and use it.
3. Anything else (no contact, several contacts, several candidate matters, none) → no button, and Michael gets one email: "Paste the Clio matter number for <name> into the row and the next email will include the pay button." Michael's pasted value always wins.
4. Every auto-link is announced in that email's copy notice to Michael ("Linked to Clio matter 00123 — Smith Living Trust"), so a wrong link is visible the first time.
5. If two pipeline items carry the same `ClioMatterID`, send nothing for that matter's bills and alert Michael.

### Pay buttons: a server link that mints the Clio link on click

Emails never contain a Clio payment link. Each button points at `https://<webhook-server>/pay/<token>`, where the token is an HMAC (`PAY_LINK_SECRET`) of `itemId|billId`. On click the server:

1. Verifies the token, re-reads the item and checks the bill's `matters` include the item's `ClioMatterID`.
2. Fetches the bill. `paid`, `void` or `deleted`, or `balance <= 0` → redirect to `payment-received.html?status=nothing-due` ("nothing is owed on this invoice").
3. Otherwise mints a Clio link (`subject: { type: "Bill", id }`, `currency: USD`, `destination_account: CLIO_OPERATING_ACCOUNT_ID`, `duration: 1 hour`, `email_address` = item `Email`, `redirect_url` = `https://www.lehr-law.com/payment-received.html`, no `amount`) and redirects to it.
4. Clio error → redirect to a page asking the client to call or reply.

This removes link expiry, single-use, Clio's ~50-link quota for a solo account, stale buttons in old emails, and Clio bearer URLs in email or Michael's copies. `/pay` gets its own rate limiter; the token and Clio URL never reach a log.

A stage email includes a button for each bill on the linked matter that is `awaiting_payment` with `balance > 0` at send time. No such bill → no button. Clio error → no button, the email still sends, Michael's notice says so. **`Signed & Paid` never shows a pay button** (Michael may mark it before a check posts in Clio); if a balance is open, Michael's notice says so instead.

When a stage email includes a bill's button, it also records `clio-bill|<billId>|awaiting_payment|<version>` as done, so a late invoice webhook doesn't send a second request for the same bill.

### Invoice events (`bill` created and updated)

Subscribe to **both** `created` and `updated` (an invoice can be created directly as `awaiting_payment`), with `fields` including `id,state,balance,updated_at,matters{id}`. The webhook body is a **hint only**: the handler always re-fetches the bill with `getBill(id)` and acts on Clio's current `state`, `balance` and `matters`, so a forged, stale or out-of-order body can do nothing the real bill doesn't support.

Dedupe key: `clio-bill|<billId>|<state>|<version>`, where version is the bill's `updated_at` at the moment it entered that state (so a reissued bill that goes paid → awaiting*payment → paid acts again, while retries of one transition act once). \_Builder confirms `updated_at` behaves this way; `etag` is the fallback.*

- Find the pipeline item whose `ClioMatterID` is in the bill's `matters`. None → ignore (the reconciliation sweep reports unmatched paid bills; see below).
- Run under `itemLock.withItemLock(itemId, …)`, the same lock the stage engine uses, so a bill event and a stage email for one client never interleave.
- `awaiting_payment` with `balance > 0` → if both flags are on, send the invoice-issued email with that bill's `/pay` button; Michael gets a copy notice.
- `paid` → email Michael and record activity. No other pipeline field changes.
- Anything else → ignore.
- While the flags are off, bill events record nothing, so invoices issued before launch are picked up by the first sweep after it.

### Launch safety: no emails about the past

Items that sat at a stage without a handler kept a stale `PreviousStage` (`stage-engine.js` returns `unhandled` without advancing it), and a deploy restarts the engine with a full baseline. So:

1. **Before deploy**, re-run the README's step 0 backfill (`PreviousStage = Stage` on every item). It becomes an explicit plan step and a README checklist line.
2. Each new handler also checks the stage change happened after `CLIENT_UPDATES_START` (a Railway variable set at launch), using the item's `Modified` time or version history, because `StageChangedAt` is only written by the engine. Older → record Success as "pre-dates client updates" and send nothing.
3. `Signing Scheduled` never sends when `SigningStart` is in the past.
4. While `CLIENT_UPDATES_ENABLED` is off, the new handlers record nothing and send nothing (returning like `unhandled`), so turning the flag on later does not find every key already used.

### Preconditions: wait for the details, then send

Each client email needs certain fields. If any is missing, the handler sends nothing to the client and does **not** record Success or advance `PreviousStage`, so the next change notification for the item (Michael filling the field in) runs it again and the email goes then. Michael is told what is missing once per item and stage (deduped on an activity key such as `<itemId>|<Stage>|waiting`), not on every notification.

The stage engine's event key is `itemId|Stage|TimelineVersion`, so each stage's email goes out at most once; moving a stage out and back does **not** resend. A second `Client Review` round therefore sends nothing; that is intended.

If Michael moves an item on while an earlier stage's email is still waiting (e.g. `Engaged` waiting on `EngagementDate`, then moved to `Drafting`), the next notification for that item alerts Michael: "The welcome email for <name> was never sent because <field> was missing." The engine checks for an unresolved `waiting` record on every run for the item, handled stage or not. _The full engagement gate, when built, reverts `Stage` on failure per the stage-engine spec §3; this wait behaviour is an interim stand-in and the gate's rule wins._

**Signing details:** the `Signing Scheduled` key also includes the normalized `SigningStart` and `SigningLocation`, so a rescheduled signing sends a short "updated signing details" note. Times render in `SigningTimeZone`, defaulting to `America/Los_Angeles` (Graph returns SharePoint dates in UTC). The welcome timeline counts from the later of `EngagementDate` and today, so a late-sent welcome never shows ranges already under way.

### Client email delivery: at most once, never silently

- Client emails use a mailer call that **throws** on failure (today `lib/mailer.js` logs and swallows every error, so a failure would be recorded as sent). Michael's copy notice is sent only after the client send resolves.
- Before sending, the handler records a `Sending` activity. On a retry that finds `Sending` without `Success`, it does not resend; it tells Michael the email "may or may not have gone out — check Sent Items".
- Client emails use `saveToSentItems: true`, so client correspondence is in the firm's mailbox and that check is possible.
- `processNotifications` becomes single-flight with a run-again flag, so overlapping Graph posts don't process one snapshot twice.

### Clio webhook lifecycle

- **Handshake:** a secret is accepted only while this process has its own webhook-create call in flight, only once per webhook id, and only if the handshake's `data.webhook_id` matches. Any other `X-Hook-Secret` is rejected.
- **Startup:** reuse an existing `enabled` webhook whose `url` equals `CLIO_WEBHOOK_URL` if this process knows its secret; otherwise recreate. Only ever delete webhooks whose `url` equals `CLIO_WEBHOOK_URL` (a developer running locally with production credentials must not delete production's webhook). _Builder verifies whether a Railway deploy overlaps old and new instances; if it does, the handshake can reach the old one, and the fix is to recreate whenever signatures fail persistently._
- **Renewal:** daily, extend before the 31-day expiry.
- **Reconciliation sweep (the source of truth; the webhook only makes it faster):** on startup and daily, for every pipeline item with a `ClioMatterID` and a non-closed stage, list its bills and run the same idempotent bill handler. This recovers events lost to deploys, crashes, the fast-ack pattern, or a suspended webhook. It also reports paid bills on Clio matters no pipeline item is linked to.

### Automation health email

A weekly email to Michael, and an immediate `[ALERT]` on failure, covering: Graph subscription expiry, Clio webhook status (`enabled`/`pending`/`suspended`) and expiry, Clio token refresh failures (401), time of the last bill event and last stage processed, and counts of `Failed` and unresolved `waiting` activity records. Paired with an external uptime check on `/`. Michael is non-technical and will not read Railway logs; silence must not mean "working".

| Stage                | Required fields                                                                                                                              |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `Engaged (Accepted)` | `Email`, `AgreementStatus = Signed`, `EngagementDate`, a known, offered `DesiredProductCode` (stands in for the full gate until it is built) |
| `Client Review`      | `Email`                                                                                                                                      |
| `Signing Scheduled`  | `Email`, `SigningStart`, `SigningLocation` (`SigningEnd`, `SigningTimeZone` used if present)                                                 |
| `Signed & Paid`      | `Email`                                                                                                                                      |

### Schema

No new columns. Index `ClioMatterID` and confirm the `EventKey` index on `Pipeline Activity` exists (the README asks for it; the new bill keys add many rows). Uses `ClioMatterID` (planned in `client-pipeline.md` §4.1 but deferred by the stage-engine spec §6) and the signing columns `SigningStart`, `SigningEnd`, `SigningTimeZone`, `SigningLocation` (recommended "add now" there, but not read by any code today). **The plan's first step checks the live list for these columns and adds any that are missing**, then updates `client-pipeline.md` §4.1 to match.

### Configuration (Railway variables)

`CLIENT_UPDATES_ENABLED`, `CLIENT_UPDATES_START`, `CLIO_PAY_LINKS_ENABLED`, `PAY_LINK_SECRET`, `CLIO_CLIENT_ID`, `CLIO_CLIENT_SECRET`, `CLIO_REFRESH_TOKEN`, `CLIO_OPERATING_ACCOUNT_ID`, `CLIO_WEBHOOK_URL` (public `https` URL of `/webhooks/clio`). The webhook secret is not a variable: it arrives in the handshake and lives in memory (see `lib/clio-webhooks.js`). Documented in `webhook-server/README.md`.

### Michael's one-time setup

1. Enable Clio Payments with the operating account connected.
2. Register an app in Clio's developer portal (scopes: Contacts, Matters, Billing, Clio Payments, webhooks), with the payment redirect base URL above.
3. Run `scripts/clio-authorize.js` once and store the printed refresh token on Railway.
4. Approve the email copy and the timeline step lengths per product; then turn the flags on.

## Reviews

A builder check and an automation/workflow review (both 2026-12-06) shaped this version. The workflow review's critical findings (deploy wakes old clients; spoofable handshake; lost webhook events) and important findings (stale webhook bodies, single-use links, swallowed mail errors, skipped waiting emails, signing time zones and reschedules, fuzzy contact matching, missing lock, silent failures) are addressed above.

## Left to the builder

Exact Clio endpoints and filters for contact, matter and bill lookups (see the unconfirmed items under Facts); how the bill handler finds a pipeline item by `ClioMatterID` (a filtered Graph list query on the indexed column); email layout (follow `intake-invite.js`); test fakes (follow the `calls`-recording fakes in `stage-engine.test.js`).

## Open for Michael (copy and content, not code)

- Email wording for all four messages.
- Step lengths per planning product.
- Wording of the invoice-issued email and the "paste the matter number" request.
