# Weekday morning digest (Flow F) and one-click decline — design

Date: 2026-12-07 · Scope: `webhook-server/` (deploys to Railway) · Status: approved by David (2026-12-07); client decline email copy pending Michael's sign-off [D17]

## Why

Michael still has to hunt through his inbox and SharePoint each morning to see which leads are approaching the two-business-day reply promise, which consultations are coming up, which bookings were cancelled, and whether any pipeline automation failed. New-lead emails now carry an **Approve** button (`PR #194`), but declining a request still requires opening SharePoint to change `Stage` and composing a decline email from scratch.

Because `webhook-server` already runs 24/7 as a single Railway instance with Microsoft Graph (`Sites.Selected` + `Mail.Send`) and Calendly API access, it can run Flow F natively and pair it with one-click Decline — no Power Automate Premium license or external database required.

## Goals

- Send Michael one scannable weekday morning digest (`7:30 AM` `America/Los_Angeles`, Mon–Fri) covering leads needing triage (with inline **Approve** and **Decline** links), consultations in the next 2 business days, stalled/cancelled/past-consult items, and unresolved `Pipeline Activity` errors from the last 7 days.
- Add a **Decline / Not a fit** link next to **Approve** on both new-lead emails and the morning digest, using a scanner-safe `GET` confirm → `POST` execute flow.
- Support closing silently in SharePoint right away, and sending Michael-approved decline emails (with optional Bar Association of San Francisco LRIS referral) behind an explicit `DECLINE_EMAIL_ENABLED` flag.
- Keep zero new npm dependencies (Node 22 `Intl.DateTimeFormat` for Pacific time) and preserve 100% backwards compatibility with already-sent `/approve/:itemId` links.

## Non-goals

- Client nudges (Flow G), post-consult wrap-up emails, or Calendly rebook-on-cancel buttons (tracked separately).
- Auto-declining any request without Michael's explicit confirmation click.
- Putting confidential intake details, notes, or message bodies inside the morning digest (link to the SharePoint item instead, per `docs/client-pipeline.md` §Flow F).
- Declining items that are no longer at `New Inquiry` (for example, `Booking Link Sent` or `Consult Scheduled` — those stay manual so a client with a live booking link never gets a conflicting decline email).

## Anti-goals (failure even if it "works")

- An Approve link can be replayed against `/decline/:itemId`, or a Decline link replayed against `/approve/:itemId`.
- Outlook Safe Links or another mail scanner triggers a decline or sends an email on `GET`.
- A client receives both a booking link and a decline email (race between Approve and Decline, or double-click).
- A Railway restart at 8:00 AM PT sends a second copy of the same day's digest, or a late-afternoon deploy sends a stale morning digest.
- Client PII (names, emails, phones, message bodies, subject lines) appears in log strings or in `/decline/:itemId` URLs.

## Approaches considered

### Digest scheduling

1. **In-process 5-minute scheduler in Railway + SharePoint `Pipeline Activity` daily dedupe key (`digest:YYYY-MM-DD`).** _Chosen._ Zero new infrastructure or dependencies, restart-safe across deploys, and fits the single-instance architecture already required by Flow E and `itemLock`.
2. **Power Automate scheduled cloud flow.** Rejected: splits logic across two platforms, cannot sign HMAC Approve/Decline URLs without sharing `APPROVAL_SIGNING_SECRET`, and duplicates Graph and HTML templates.
3. **Railway Cron Job service.** Rejected: requires a separate Railway service and duplicated environment variables for a small read-only job.

### Token security for Decline links

1. **Domain-separated HMAC payload (`decline:${itemId}.${exp}`) reusing `APPROVAL_SIGNING_SECRET`, while keeping legacy `${itemId}.${exp}` for `approve`.** _Chosen._ Zero extra Railway secret to rotate, zero breakage to existing Approve links in Michael's inbox, and cryptographically prevents cross-route replay.
2. **Separate `DECLINE_SIGNING_SECRET`.** Optional future override; unnecessary friction for v1 when domain separation already isolates actions.

## Design — Part A: One-Click Decline (`GET/POST /decline/:itemId`)

### Flow

```text
New-lead email & Daily Digest (single New Inquiry item, not auto-settled)
  └─ Approve link (/approve/:itemId) + Decline link (/decline/:itemId)

Michael clicks Decline → GET /decline/:itemId?exp&sig
  → verify domain-separated HMAC token (action: "decline")
  → read item from SharePoint
      ├─ not found → 404 "Request not found"
      ├─ Stage in CLOSED_STAGES → 200 "Already closed" (shows Stage & ClosedReason)
      ├─ BookingLinkSentAt set → 409 "Booking link already sent"
      ├─ Stage !== "New Inquiry" → 409 "Not declined" (wrong stage; handle manually)
      └─ Stage === "New Inquiry" → confirmation page:
           client name + service only, reason radio buttons,
           optional SF Bar LRIS referral checkbox, "Confirm decline" button
           (GET never sends or writes anything)

Michael submits form → POST /decline/:itemId?exp&sig
  → verify domain-separated HMAC token
  → acquire shared itemLock.withItemLock(itemId, ...)
  → re-read item from SharePoint → re-check guards
  → if reason !== "silent" AND DECLINE_EMAIL_ENABLED === "true" AND email valid:
       send decline email to client
  → update SharePoint:
       Stage, ClosedReason, StageChangedAt, PreviousStage (= Stage)
  → record Pipeline Activity row (if SHAREPOINT_ACTIVITY_LIST_ID is set)
  → render result page
```

### Token & HTTP hardening

- `createApprovalTokens` in `lib/approval-token.js` gains an optional `action` parameter (default `"approve"`):
  - `"approve"` signs `${itemId}.${exp}` (identical to current behavior, so already-sent Approve emails keep working).
  - Any other action (such as `"decline"`) signs `${action}:${itemId}.${exp}` and checks that exact payload on `verify`.
  - Add `buildDeclineUrl(baseUrl, itemId, { exp, sig })` → `${base}/decline/${encodeURIComponent(itemId)}?exp=${exp}&sig=${sig}`.
- Middleware on `/decline`: `webhookLimiter`, `Cache-Control: no-store`, `X-Robots-Tag: noindex`, `Referrer-Policy: no-referrer`.
- Invalid signature returns `403` ("Link not valid"); expired signature returns `410` ("Link expired").
- `POST /decline/:itemId` uses a route-level `express.urlencoded({ extended: false, limit: "4kb" })` parser so form submissions work cleanly without affecting JSON/raw webhook routes.

### Shared per-item lock (`server.js`)

Create one shared `itemLock = createItemLock()` in `createApp` and inject it into `bookingApproval`, `leadDecline`, and `stageEngine` so concurrent Approve and Decline clicks on the same item serialize cleanly.

### Reason mapping & SharePoint writes

| Form value              | Label shown to Michael    | Target `Stage` | `ClosedReason`          | Client email variant                      | Default LRIS referral checkbox |
| ----------------------- | ------------------------- | -------------- | ----------------------- | ----------------------------------------- | ------------------------------ |
| `outside-practice-area` | Outside practice area     | `Not a Fit`    | `Outside practice area` | Outside practice area                     | Checked                        |
| `not-a-fit`             | Not a fit                 | `Not a Fit`    | `Not a fit`             | General decline                           | Checked                        |
| `at-capacity`           | At capacity               | `Declined`     | `At capacity`           | General decline                           | Checked                        |
| `conflict`              | Conflict of interest      | `Declined`     | `Conflict`              | General decline (never mentions conflict) | Checked                        |
| `silent`                | Close silently (no email) | `Declined`     | `Closed silently`       | None                                      | N/A                            |

- Any unrecognized `reason` value on `POST` is rejected with `400`.
- Set `PreviousStage` equal to the new `Stage` on the same SharePoint `PATCH` alongside `ClosedReason` and `StageChangedAt`, so Flow E treats the self-update as a no-op and does not emit a redundant unhandled transition event.
- When `SHAREPOINT_ACTIVITY_LIST_ID` is configured, write a `Pipeline Activity` row (`eventType: "lead:declined"`, `eventKey: "${itemId}|decline"`, `actorOrFlow: "lead-decline"`, `outcome: "Success"`, `summary: "Request closed (${closedReason})"` — no PII).
- Mark SharePoint **after** the email is accepted by the mailer. If the SharePoint write fails after the client email was sent, log the error (PII-safe keys only) and email `[ALERT] Decline email sent but not recorded (item ${itemId})` to Michael, mirroring `lib/booking-approval.js`.

### Feature-flag rollout behavior

- `DECLINE_ENABLED=true` (plus `APPROVAL_SIGNING_SECRET` and `PUBLIC_BASE_URL` — does **not** require Calendly env vars) enables `/decline` routes and shows the **Decline** button.
- `DECLINE_EMAIL_ENABLED=true` turns on client-facing decline emails. While unset, the confirmation page still lets Michael pick a reason and states clearly: _"Automatic decline emails are off. Submitting closes this item in SharePoint without emailing the client."_

### New-lead email change (`lib/approval-pages.js`)

- `buildApprovalNotice({ approveUrl, declineUrl, auto })` places a secondary outlined button (`Decline / Not a fit`, `#6b6559` border and text, `margin-left: 10px`) beside the primary navy `Approve and send booking link` button, and adds a second labeled URL line in plain text (`Decline / Not a fit: <url>`).
- When `autoSettled` is true (auto-sent, already sent, or wrong stage), neither button is rendered.

## Design — Part B: Weekday Morning Digest (Flow F)

### Schedule & timezone handling (`lib/daily-digest.js`)

- Uses built-in Node 22 `Intl.DateTimeFormat` targeting `DAILY_DIGEST_TIMEZONE` (default `America/Los_Angeles`), which handles PST/PDT transitions automatically with zero new npm dependencies.
- Runs on a 5-minute `setInterval(...).unref()` tick plus one startup check.
- Fires on weekdays (`Mon`–`Fri`) when local time is `>= DAILY_DIGEST_TIME` (default `07:30`) and `< 12:00` (a noon cutoff prevents stale afternoon sends after a late deploy).

### Restart-safe idempotency

- Local Pacific date key `YYYY-MM-DD` forms the deterministic `EventKey = "digest:YYYY-MM-DD"` in `Pipeline Activity`.
- An in-process single-flight guard plus `lastSentDate` memory cache prevents repeated Graph queries on every 5-minute tick once the day's digest has sent.
- Before sending, check `activityClient.findSuccessByEventKey("digest:YYYY-MM-DD")`.
- After `mailer.sendEmail` succeeds, write the `Success` row (`eventType: "digest:daily"`, `actorOrFlow: "daily-digest"`, `summary: "Daily digest sent (${counts})"`, `pipelineItemId: null`).
- If `SHAREPOINT_ACTIVITY_LIST_ID` is unset, log a warning at startup and keep the scheduler disabled — never risk duplicate morning emails across Railway restarts without durable dedupe.

### Data queries

- `sharepointClient.listOpenPipelineItems()`: paginated `GET /sites/{siteId}/lists/{listId}/items?expand=fields&$filter=<Stage not in CLOSED_STAGES>&$top=200`, following `@odata.nextLink`, with `Prefer: HonorNonIndexedQueriesWarningMayFailRandomly`.
- `activityClient.listRecentFailedActivities(sinceIso)`: `GET` `Pipeline Activity` filtered to `Outcome eq 'Failed'` and `EventTimestamp ge '${sinceIso}'` (last 7 days).

### Digest sections & thresholds

All sections are sorted deterministically and carry **no** client message bodies, phone numbers, or confidential notes:

1. **Needs review / new inquiries (`Stage === "New Inquiry"`):**
   - Sorted oldest `InquiryReceivedAt` first.
   - Shows client name, desired service, age in business days (flagged in `#c62828` if `>= 2` business days to protect the site's two-business-day reply promise), SharePoint item link (`webUrl`), and inline **Approve** and **Decline** links.
   - If `Notes` contains `[NEEDS REVIEW`, omit the Approve/Decline buttons and display a `[NEEDS REVIEW]` badge with the SharePoint link instead.
2. **Upcoming consultations (next 2 business days):**
   - `Stage === "Consult Scheduled"` with `ConsultStart` from the start of today (`00:00` local) through the end of the second business day (so Friday covers Saturday, Sunday, and Monday).
   - Sorted earliest `ConsultStart` first, formatted in Pacific time (`Tue Dec 8, 10:00 AM PT`), with client name, service, and SharePoint link.
3. **Needs follow-up / stalled items:**
   - **Past consultations still marked `Consult Scheduled`:** `ConsultEnd` in the past (reminder to mark `Consult Held` or `No Response`).
   - **Cancelled consultations:** `Stage === "Consult Cancelled"`.
   - **Approved, not yet booked:** `Stage === "Booking Link Sent"` with `BookingLinkSentAt` more than 5 business days ago.
   - **Waiting on intake / review:** `Stage` in `["Consult Held", "Intake Under Review"]` with `StageChangedAt || InquiryReceivedAt` more than 7 calendar days ago.
4. **Automation errors (last 7 days):**
   - Shown only when count `> 0`. Lists `EventTimestamp`, `EventType`, `Summary`, and `ErrorDetails` (truncated, no PII).

### Empty-day behavior

- Controlled by `DAILY_DIGEST_SEND_WHEN_EMPTY` (default `true`): when all 4 sections are empty, sends a short 2-line heartbeat email (_"All clear for Tuesday, Dec 8 — no open inquiries, upcoming consultations, stalled items, or system errors."_) so Michael knows the service is alive.
- Setting `DAILY_DIGEST_SEND_WHEN_EMPTY=false` skips sending on quiet days.

### HTML & plain-text format

- Single-column `max-width: 600px` email using existing Lehr Law tokens (`#0b1d33` navy, `#c5a55a` gold, `#f5f0e8` cream, `#6b6559` muted, `#c62828` alert red), inline styles only for Outlook compatibility, and a full plain-text counterpart.
- Subject format: `Daily pipeline digest — Tue Dec 8 (3 new, 2 consults)` or `Daily pipeline digest — Tue Dec 8 (all clear)`. No client names appear in the subject, so logging it or showing it in lock-screen previews leaks zero PII.

### Manual dry-run CLI (`webhook-server/scripts/send-digest.js`)

- Follows `scripts/send-lead-ack.js`: supports `--dry-run` (default: fetches live SharePoint data and prints the plain-text digest and section counts to stdout without sending or recording) and `--send` (emails `MICHAEL_EMAIL`; requires `--record` to write the `digest:YYYY-MM-DD` dedupe row).
- No unauthenticated HTTP endpoint is exposed on `server.js` for triggering digests.

## Draft client-facing decline email copy (for Michael's approval [D17])

Both drafts below follow `lehr-law-copy-qa` rules (plain language, Michael named directly, sentences at most 25 words, no em dashes, no fabricated claims or phone numbers) and must also be added to `docs/michael-email-copy-review.md` before `DECLINE_EMAIL_ENABLED` is turned on.

### Template A — General decline (`Conflict`, `At capacity`, `Not a fit`)

**Subject:** `Your inquiry to Michael Lehr`

> Hi {first name},
>
> Thank you for contacting Lehr Law. Michael reviewed your message and is not able to take on this matter.
>
> _(Included when the referral box is checked:)_
> If you are looking for another California attorney, the Bar Association of San Francisco runs a Lawyer Referral and Information Service. You can reach them at (415) 989-1616 or https://www.sfbar.org/lris/.
>
> Because legal deadlines can apply to estate and probate matters, please do not wait to speak with another attorney if you need legal help.
>
> This message does not create an attorney-client relationship, and Michael has not given legal advice on your situation.
>
> Lehr Law · Estate Planning · San Francisco

`Conflict` uses Template A so the email never discloses the existence or nature of a conflict.

### Template B — Outside practice area

**Subject:** `Your inquiry to Michael Lehr`

> Hi {first name},
>
> Thank you for contacting Lehr Law. Michael's practice is focused on California estate planning, trust administration, and probate, so he is not able to assist with this matter.
>
> _(Included when the referral box is checked:)_
> If you are looking for another California attorney, the Bar Association of San Francisco runs a Lawyer Referral and Information Service. You can reach them at (415) 989-1616 or https://www.sfbar.org/lris/.
>
> Because legal deadlines can apply to estate and probate matters, please do not wait to speak with another attorney if you need legal help.
>
> This message does not create an attorney-client relationship, and Michael has not given legal advice on your situation.
>
> Lehr Law · Estate Planning · San Francisco

## SharePoint changes (manual, in list settings)

- **`Client Pipeline` list:**
  - Confirm `ClosedReason` (single line of text) exists (already specified in `docs/client-pipeline.md` §4.1).
  - Confirm `Stage` allows `Declined` and `Not a Fit` (already in `CLOSED_STAGES` in `lib/sharepoint.js`).
  - Index the `Stage` column (List settings → Indexed columns) so `listOpenPipelineItems()` stays under SharePoint's 5,000-item list view threshold.
- **`Pipeline Activity` list:**
  - Confirm the `PipelineItem` lookup column is **not Required**, so list-wide `digest:YYYY-MM-DD` dedupe rows can be written with no pipeline item reference. (If it is Required, make it optional before enabling `DAILY_DIGEST_ENABLED`.)
  - Confirm `EventKey` and `EventTimestamp` are indexed.

## Config (Railway environment variables)

Add to `.env.example`, `webhook-server/README.md`, and Railway **Variables**:

| Variable                       | Default / Required    | Purpose                                                                                                              |
| ------------------------------ | --------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `DECLINE_ENABLED`              | `false`               | Enables `GET/POST /decline/:itemId` and shows Decline links (requires `APPROVAL_SIGNING_SECRET` + `PUBLIC_BASE_URL`) |
| `DECLINE_EMAIL_ENABLED`        | `false`               | Sends client decline emails on non-silent declines (keep `false` until Michael signs off on copy)                    |
| `DAILY_DIGEST_ENABLED`         | `false`               | Starts the weekday morning digest scheduler (requires `SHAREPOINT_ACTIVITY_LIST_ID`)                                 |
| `DAILY_DIGEST_TIME`            | `07:30`               | Local `HH:MM` (24-hour) after which the weekday digest sends                                                         |
| `DAILY_DIGEST_TIMEZONE`        | `America/Los_Angeles` | IANA timezone for weekday and consultation-window math                                                               |
| `DAILY_DIGEST_SEND_WHEN_EMPTY` | `true`                | Sends an "All clear" heartbeat on quiet mornings when `true`; skips sending when `false`                             |

Existing prerequisites: `APPROVAL_SIGNING_SECRET`, `PUBLIC_BASE_URL`, and `SHAREPOINT_ACTIVITY_LIST_ID`.

The startup `listening` log adds `declines`, `declineEmail`, and `dailyDigest` booleans alongside `approvals`.

## Planned module breakdown & tests (`node --test`)

- `lib/approval-token.js` + `lib/approval-token.test.js`: optional `action` parameter (`"approve"` default, `"decline"` domain-separated), `buildDeclineUrl`, cross-action replay rejection tests.
- `lib/decline-email.js` + `lib/decline-email.test.js`: builds Template A / Template B with optional SF Bar LRIS referral, HTML escaping on `firstName`, no em dashes in copy.
- `lib/lead-decline.js` + `lib/lead-decline.test.js`: shared `itemLock`, SharePoint guards (not found, closed, booking link sent, wrong stage), email-then-SharePoint write order, `PreviousStage = Stage` self-update guard, alert email if SharePoint write fails after email sent, `Pipeline Activity` row.
- `lib/approval-pages.js` + `lib/approval-pages.test.js`: `buildApprovalNotice` secondary Decline button, `renderDeclineConfirmPage` (name + service only, reason radios, LRIS checkbox, off-mode notice when `DECLINE_EMAIL_ENABLED` is false), `renderResultPage` reuse.
- `lib/sharepoint.js` + `lib/sharepoint.test.js`: `listOpenPipelineItems()` with `@odata.nextLink` pagination.
- `lib/pipeline-activity.js` + `lib/pipeline-activity.test.js`: optional `pipelineItemId` (`null` omits `PipelineItemLookupId`), `listRecentFailedActivities(sinceIso)`.
- `lib/daily-digest.js` + `lib/daily-digest.test.js`: Pacific timezone + DST + weekday/weekend + noon-cutoff window math, business-day age calculation, 2-business-day consult window (including Friday → Monday), stalled-item thresholds, `digest:YYYY-MM-DD` dedupe across restarts, empty-day heartbeat vs. skip, HTML escaping, PII-free subject and logs.
- `scripts/send-digest.js`: `--dry-run` (default) and `--send` (`--record` opt-in) CLI.
- `server.js` + `server.test.js`: shared `itemLock`, `/decline/:itemId` GET/POST routes, rate limit + security headers, 400/403/404/409/410 responses, cross-action token rejection (approve token rejected on `/decline`, decline token rejected on `/approve`), concurrent approve + decline serialized, `DECLINE_ENABLED` / `DECLINE_EMAIL_ENABLED` / `DAILY_DIGEST_ENABLED` wiring, startup scheduler + `listening` flags.

## Rollout

1. Merge implementation with `DECLINE_ENABLED`, `DECLINE_EMAIL_ENABLED`, and `DAILY_DIGEST_ENABLED` unset (zero behavior change).
2. Verify SharePoint `Stage` index, `ClosedReason` column, and optional `PipelineItem` lookup + indexes on `Pipeline Activity`.
3. Run `node scripts/send-digest.js --dry-run` against the live SharePoint lists and verify counts, links, and formatting.
4. Enable `DAILY_DIGEST_ENABLED=true` and `DECLINE_ENABLED=true` (silent close only) in Railway; observe the first morning digest and test one silent decline on a test item.
5. Add the decline email templates to `docs/michael-email-copy-review.md` and get Michael's sign-off **[D17]**.
6. Set `DECLINE_EMAIL_ENABLED=true` in Railway.

## Decisions

1. **Digest schedule and quiet mornings (decided 2026-12-07):** `7:30 AM` Pacific, Mon–Fri, with the short "All clear" heartbeat on quiet days (`DAILY_DIGEST_SEND_WHEN_EMPTY=true`).
2. **Stalled-item thresholds (decided 2026-12-07):** `New Inquiry >= 2` business days, `Booking Link Sent > 5` business days, `Consult Held` / `Intake Under Review > 7` calendar days, and past `Consult Scheduled` items whose `ConsultEnd` has passed.
3. **Decline email copy (LRIS phone decided 2026-12-07; copy pending Michael [D17]):** Include `(415) 989-1616` alongside `https://www.sfbar.org/lris/`. Michael still signs off on Templates A and B (including the legal-deadline caution sentence) before `DECLINE_EMAIL_ENABLED=true`.
4. **Rollout order for Decline (decided 2026-12-07):** Enable `DECLINE_ENABLED=true` (silent SharePoint close) right away while Michael reviews the decline email copy; flip `DECLINE_EMAIL_ENABLED=true` after his sign-off.
5. **Scope of one-click Decline (decided 2026-12-07):** Keep `Booking Link Sent` items manual-only so a client holding an active single-use booking link never receives a conflicting decline email.
