# One-click consultation approval — design

Date: 2026-12-07 · Scope: `webhook-server/` (deploys to Railway) · Status: draft for approval

## Why

Today every consultation request waits until Michael reads it and writes the
client an email with a booking link. That email is the slowest step between a
request and a booked consultation, and the server never learns that he sent
it. We want approval to take one click, and we want the server to record it.
Requests that only ask for the Complete Living Trust Package are routine
enough that they should get a booking link straight away, with no click.

## Goals

- Michael's new-lead email carries an **Approve** button. One click on it, and
  one more on the confirmation page, emails the client a booking link.
- A request whose services are exactly `Complete Living Trust Package`
  (`TRUST_PACKAGE`, and no other service) gets its booking link automatically,
  inside the acknowledgment email.
- Each booking link is a single-use Calendly link created for that lead.
- The pipeline item in SharePoint records that a link went out, when, and
  whether Michael approved it or the rule sent it.

## Non-goals

- Auto-sending for any service other than the trust package on its own (option
  B, "any document service", was considered and rejected).
- Changing the Tally or chat-lead flows beyond what `processContactLead`
  shares with Jotform (see Decisions).
- Declining from the email. Declines stay manual for now.
- Putting any booking link on the website. The site stays request-first.

## Anti-goals (failure even if it "works")

- A link reaches a client Michael didn't approve: because a mail scanner
  opened the Approve URL, because someone guessed or edited that URL, or
  because the auto rule fired on a mixed or flagged request.
- A client gets two booking emails for one request (double-click, retry, or
  auto-send followed by a manual approval).
- Client names, emails or the booking URL show up in a log message string or in
  the approval URL.

## Approaches considered

1. **Signed Approve link, a single-use Calendly link per lead, and approval
   recorded in SharePoint.** Picked. It is the only option that is truly
   one click and also means only the approved person can book. Costs: a
   Calendly API token and a new public route.
2. **Same, but using the public event-type URL with name and email
   pre-filled.** Rejected: the link can be forwarded and reused, and bookings
   only match back to a request by email address.
3. **Approve by changing the Stage in SharePoint, with no button.** Rejected:
   not one click, and more work for Michael than the email he writes today.

## Decisions (made with David)

- Approach 1.
- The auto rule is option A: the Jotform `services` list is exactly
  `["Complete Living Trust Package"]`.
- Auto-sent clients get **one** email: the acknowledgment with the booking link
  in it, not an acknowledgment followed by a second email.

## Design

### Flow

```
Jotform webhook → processContactLead
  ├─ sync SharePoint item (existing)  → itemId, action
  ├─ auto rule matches AND single item (not flagged-multiple, sync ok)?
  │     yes → create Calendly single-use link
  │           → ack email WITH booking link
  │           → mark item (BookingLinkSentAt, BookingLinkSentBy = "Auto")
  │           → Michael's email says "Booking link sent automatically"
  │     no  → normal ack email (no link)
  │           → Michael's email has an Approve button (if we have an itemId)
  └─ Clio Grow relay (existing, unchanged)

Michael clicks Approve → GET /approve/:itemId?exp&sig
  → confirmation page (client name, services, one "Send booking link" button)
  → POST /approve/:itemId (same exp & sig)
      → lock the item → already sent? show "already sent on <date>", stop
      → create Calendly single-use link → email the client
      → mark item (BookingLinkSentAt, BookingLinkSentBy = "Michael",
        Stage = "Booking Link Sent")
      → "Sent" page

Client books → /webhooks/calendly invitee.created (existing)
  → syncCalendlyBooking matches by email → Stage "Consult Scheduled"
```

### Approval link

- URL: `${PUBLIC_BASE_URL}/approve/<itemId>?exp=<unix seconds>&sig=<hex>`.
- `sig` = HMAC-SHA256 with `APPROVAL_SIGNING_SECRET` over `<itemId>.<exp>`,
  compared with `crypto.timingSafeEqual`. `exp` = now + 30 days.
- Holds only the SharePoint item ID. Client details are read from SharePoint at
  click time, so nothing personal sits in the URL, in mail-scanner logs or in
  browser history.
- **GET never sends anything.** Outlook Safe Links and similar scanners fetch
  every link in incoming mail, so the send happens only on the POST from
  the confirmation page.
- Both routes: rate-limited like `/webhooks`; `Cache-Control: no-store`,
  `X-Robots-Tag: noindex`, `Referrer-Policy: no-referrer`; an invalid or
  expired signature returns a plain 403/410 page with no detail.
- Pages are minimal server-rendered HTML; every interpolated value goes
  through `escapeHtml` (`lib/html.js`).

### Idempotency and races

- Before sending, take the per-item lock (`lib/pipeline-item-lock.js`) and
  re-read the item. If `BookingLinkSentAt` is set, don't send. Show when and
  by whom it was sent instead. This covers double-clicks, refreshes and
  clicking Approve on a lead that was already auto-sent.
- Mark the item **after** the email is accepted by the mailer. If the
  SharePoint write then fails, alert Michael (existing alert pattern) instead of
  retrying the send.

- A link is sent only while the item's `Stage` is `New Inquiry`, on both
  paths. The lead sync reuses any open item for the same email, so without
  this an engaged or declined client who submits the form again would be
  sent "book a consultation" unreviewed. Michael's email and the approve pages
  name the stage and say to send a link by hand. (Added after the final
  review.)
- "Already sent" skips the plain acknowledgment only for a duplicate delivery
  of the same request; a new request on a reused item is still acknowledged.

### Auto rule

- Applies to the Jotform source only. It also requires `LEAD_ACK_ENABLED=true`: the link travels inside the
  acknowledgment email, so while that copy is switched off, the request gets
  the Approve button instead. `processContactLead` gains an optional
  `serviceLabels` argument; the Jotform route passes `lead.serviceLabels`.
- Matches when `serviceLabels` has exactly one entry, equal to the
  `TRUST_PACKAGE` label from `product-contract.json` (looked up by code, not a
  string literal).
- Skipped when the sync result is `flagged-multiple`, failed or disabled (no
  single item to record against). That request falls back to the Approve
  button, or to a manual send when there is no itemId.
- If creating the Calendly link fails, send the normal acknowledgment, give
  Michael's email the Approve button, and add an alert line to his email.

### Calendly client

- New `lib/calendly-api.js`: `createSingleUseLink()` →
  `POST https://api.calendly.com/scheduling_links`
  `{ max_event_count: 1, owner: CALENDLY_EVENT_TYPE_URI, owner_type: "EventType" }`,
  bearer `CALENDLY_API_TOKEN`; returns `resource.booking_url`. Retries 429 only, honouring `Retry-After`, and attaches `err.status`. A 5xx
  is not retried: the POST may already have created a link, and a retry could
  create a second one (the reasoning `graph-client.js` uses).

### Emails

- **Acknowledgment with link** (auto path): `buildLeadAckEmail` takes an
  optional `bookingUrl`. Without it, output is unchanged. With it, the
  "we'll reply within {{REPLY_TIME}}" paragraph is replaced by the booking
  paragraph and link.
- **Approved booking email** (manual path): new `buildBookingInviteEmail({
firstName, bookingUrl })` in `lib/booking-invite.js`.
- **Michael's new-lead email**: adds either the Approve button (escaped href)
  or a line saying the link was sent automatically.
- Client-facing wording in both client emails needs Michael's sign-off
  (approved-templates rule, `docs/client-pipeline.md` [D17]). Wording ships as a
  draft and is reviewed in the PR.

### SharePoint changes (manual, in the list settings)

- New `Stage` choice: `Booking Link Sent` (between `New Inquiry` and
  `Consult Scheduled`). The stage engine has no handler for it and returns
  `unhandled`, which is a no-op. `findOpenItemByEmail` still treats the
  item as open.
- New columns: `BookingLinkSentAt` (date/time), `BookingLinkSentBy` (choice:
  `Michael`, `Auto`).
- Update `docs/client-pipeline.md` (stages line and the field table).

### Config

New Railway variables, also added to `.env.example` and `webhook-server/README.md`:

| Variable                  | Purpose                                                                |
| ------------------------- | ---------------------------------------------------------------------- |
| `CALENDLY_API_TOKEN`      | Personal access token for `scheduling_links`                           |
| `CALENDLY_EVENT_TYPE_URI` | The consultation event type (`https://api.calendly.com/event_types/…`) |
| `APPROVAL_SIGNING_SECRET` | HMAC key for approval links (`openssl rand -hex 32`)                   |
| `PUBLIC_BASE_URL`         | The service's public origin, used to build approval links              |

If any are unset, the feature turns itself off: no Approve button, no auto-send,
today's behaviour. The startup `listening` log reports `approvals: true|false`, alongside
`calendlySigning` and the other flags; the `/` health response is unchanged.

### Tests (colocated, `node --test`)

- `lib/approval-token.test.js`: sign/verify round trip, tampered id, tampered
  exp, expired, wrong secret, length-mismatched sig.
- `lib/calendly-api.test.js`: request shape, `booking_url` extraction, retry on
  429, `err.status` on failure.
- `lib/lead-ack.test.js`: unchanged output without `bookingUrl`; link present
  and escaped with it; reply-time parity test still passes.
- `lib/booking-invite.test.js`: link present and escaped.
- `server.test.js`: GET shows confirm page and sends nothing; POST sends once;
  second POST is a no-op; bad/expired sig rejected; auto rule fires for exactly
  `[TRUST_PACKAGE]` and not for `[TRUST_PACKAGE, WILL_ONLY]`, not on
  `flagged-multiple`; Calendly failure falls back to the Approve button;
  feature off when env is missing.

## Left to the builder

- Whether to pre-fill name/email on the booking URL (`?name=&email=`), and
  whether to tag it (e.g. `utm_content=<itemId>`) so `invitee.created` can
  match by item, not by email. Verify against Calendly's docs first. Without it,
  the existing email match stands.
- Exact page markup and email copy (copy goes to Michael for approval).
- Whether `syncCalendlyBooking` should prefer an item in `Booking Link Sent`
  when several open items share an email.

## Rollout

1. Merge with env unset → no behaviour change.
2. Add the SharePoint stage and columns.
3. Set the four variables in Railway, check `/` health output, then send one
   test request through each path (auto and manual) to a test address.
