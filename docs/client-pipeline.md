# Client Pipeline — Microsoft 365 Build Specification

This document is the build spec for the client intake and matter pipeline
behind lehr-law.com: SharePoint lists, Power Automate flows, Microsoft
Bookings, e-signature, and Clio boundaries. The website side (two-path CTAs,
the contact form contract, and the onboarding page) is already implemented
in this repository; everything below is built in the firm's Microsoft 365
tenant by an administrator.

Status of this spec: reviewed against an independent plan review
(July 2026). Items marked **[Decision D#]** require Michael's approval
before that piece goes live — the full checklist is in
[Decisions for Michael](#14-decisions-for-michael).

Nothing in this document is legal advice; sections touching signing
formalities, client funds, and conflict checks exist to be _reviewed and
corrected by Michael_, not to define legal procedure.

> **Reality check (updated 2026-12-08).** Nothing here runs on Power
> Automate. What exists is `webhook-server`, a Node service on Railway making
> direct Microsoft Graph calls — see
> [`docs/superpowers/specs/2026-07-18-calendly-intake-to-sharepoint-design.md`](superpowers/specs/2026-07-18-calendly-intake-to-sharepoint-design.md)
> and [`webhook-server/README.md`](../webhook-server/README.md). Where a flow
> below names a Power Automate trigger or connector action, read it as the
> original design and take the as-built note under that flow as current.
>
> **Not built:** §2's shared Bookings page and Flows A to C. There is no
> self-booking anywhere on the site, and `calendly` appears nowhere under
> `public/`. A consultation request goes through the Jotform form on
> `contact.html`; Michael approves it, and the service mints a **single-use**
> Calendly scheduling link through the Calendly API
> (`lib/calendly-api.js`, `max_event_count: 1`). Calendly is server-side
> only. Flow F (daily digest) is built, and Flow G (client reminders) is
> built but off; see their sections.
>
> **Built and live:** the product contract (§3); the `Client Pipeline` sync
> (§4.1, with a trimmed column set rather than the fuller schema below); the
> `Pipeline Activity` ledger (§4.2); the Flow D equivalent for website
> messages, now from **Jotform** rather than Tally, plus a third source the
> flows below do not cover, the Website Assistant chat lead at
> `POST /api/chat-lead`; the Flow E stage engine, for the `Consult Held`,
> `Fee Agreement Draft` and `Engaged (Accepted)` cases, driven by a Graph change-notification subscription; one-click booking
> approval at `/approve/:itemId`; the Clio Grow inbox relay; and the
> questionnaire receipt webhook. Email goes through Graph's **`/sendMail`**,
> not SMTP: this tenant's Security Defaults policy blocks Basic Auth SMTP
> outright, which Power Automate's Outlook connector would also be subject to.
>
> **Built but dormant,** because the variables that gate them are unset on the
> live service: the client acknowledgment (`LEAD_ACK_ENABLED`; the copy in
> `webhook-server/lib/lead-ack.js` awaits Michael's approval **[D17]**), the
> questionnaire invite (`INTAKE_INVITE_ENABLED` **and** `INTAKE_FORM_URL`),
> the optional encrypted SSN form link (`INTAKE_SSN_FORM_URL`), and the
> questionnaire receipt webhook (`JOTFORM_INTAKE_WEBHOOK_SECRET`, which also
> needs `INTAKE_FORM_URL` before its route registers at all).
>
> **Built 2026-12-12, off until configured:** client folders on
> `Engaged (Accepted)` (`CLIENT_FOLDERS_ENABLED`, plus the `ClientFolderURL`
> column), and the Clio sync marking an issued bill `Requested`.
>
> **Still a future plan:** `Matter Tasks` and `Product Playbooks` (§4.3,
> §4.4), e-signature, document generation, and the Clio boundary beyond the
> Clio Grow relay.

---

## 1. Pipeline at a glance

```text
Website visitor
   ├── Booking link Michael emails          → Calendly (as actually built —
   │   after reviewing a request              not Microsoft Bookings; see
   │                                          the "Reality check" note above)
   └── "Request a consultation" (all CTAs)  → embedded Jotform form → webhook
                     │                                        │
                     ▼                                        ▼
      (as-built: webhook-server → Graph, not a Power Automate Flow A/B/C)   Flow D (webhook)
                     └──────────────┬─────────────────────────┘
                                    ▼
                    SharePoint list: CLIENT PIPELINE  (one row per prospective matter)
                                    │  Stage changes drive Flow E (stage engine)
   Consult → Intake review → Fee agreement (e-sign) → GATED acceptance ("Engaged")
       → client folder created → product playbook timeline → calendar + tasks
       → signing ceremony (in person: sign, notarize, second payment via Clio)
       → funding follow-up → complete
                                    │
                    Flow F: daily digest to Michael   Flow G: capped client nudges
```

Two goals drive every design choice: **less administrative load on Michael**
(he works from one daily digest and one list, not his inbox) and **higher
perceived service for clients** (instant acknowledgment, a personal timeline,
proactive reminders, nothing dropped).

---

## 2. Prerequisite: shared Bookings page

> **Superseded** — the site uses Calendly instead (see the "Reality check"
> note at the top of this document). Kept for historical context on why
> a personal Bookings page wouldn't have worked, in case Bookings is ever
> reconsidered.

The site currently links to Michael's personal "Bookings with me" page.
Personal booking pages **cannot trigger Power Automate flows and cannot ask
custom questions** — the Bookings connector's appointment triggers require
the _Bookings business SMTP address of a shared booking page_, and only
Bookings admins can create appointment-trigger flows (max 5 flows per
Bookings mailbox). Sources:
<https://learn.microsoft.com/en-us/microsoft-365/bookings/power-automate-integration>
and <https://learn.microsoft.com/en-us/connectors/microsoftbookings/>.

Create a shared Bookings page (e.g. **"Lehr Law – Consultations"**):

- **Public service — "Estate Planning Consultation"**
  - Label wording ("Free" vs "Complimentary") **[D2]**; duration, buffer,
    scheduling notice, cancellation window, and location options Michael
    actually supports **[D6]**
  - Confirmation/reminder email templates and a short
    no-attorney-client-relationship notice, approved by Michael **[D17]**
  - **Custom questions** (answers arrive in the flow trigger payload):
    1. What do you need help with? — the product _labels_ from the
       [product contract](#3-product-contract) (mapped to codes in Flow A)
    2. How did you hear about the firm?
    3. Briefly, what prompted this? — with guidance **not** to include
       confidential detail. Never invite asset, beneficiary, health, or
       adverse-party specifics in the public form.
- **Internal service — "Signing Ceremony" (60–90 min)**, hidden from the
  public page. Document how it is scheduled internally (from the Bookings
  calendar, not the public link).

The website no longer links to a booking page: its CTAs request a
consultation through the contact form, and Michael sends the booking link
by email after reviewing the request.

## 3. Product contract

Canonical taxonomy lives in
[`public/js/product-contract.json`](../public/js/product-contract.json)
(`contract_version: 3`). Codes are stable database keys; labels are display
text. The same values must be used everywhere:

| `product_code`                  | Label                         |
| ------------------------------- | ----------------------------- |
| `TRUST_PACKAGE`                 | Complete Living Trust Package |
| `WILL_ONLY`                     | Will Only                     |
| `POWER_OF_ATTORNEY`             | Power of Attorney             |
| `ADVANCE_HEALTH_CARE_DIRECTIVE` | Advance Health Care Directive |
| `PROBATE_ADMINISTRATION`        | Probate Administration        |
| `TRUST_ADMINISTRATION`          | Trust Administration          |
| `TRUST_AMENDMENT`               | Trust Amendment               |
| `NOT_SURE_OTHER`                | Not sure yet / another need   |

Open taxonomy decisions: final inventory and whether Trust Funding becomes
a selectable product **[D3]**; whether "Not sure" and "Other" remain
combined **[D5]**. Any change bumps `contract_version` and updates: the
Jotform form's options and hidden-field default, both JSON copies, the
embed URLs in `contact.html`, and this table. The SharePoint
`DesiredProductCode` and `DesiredProductLabel` columns are single-line
text, so they need no change; existing rows keep their old values.

**Website form contract (v3, Jotform — implemented).** The site has no
self-booking: every "Request a consultation" button links to
`contact.html#message`, which embeds Jotform form **261987912769074**
inline via `js/jotform-embed.js`. Phone number is optional on the form
(Michael's decision, 2026-12-19; email stays required); the webhook already
treats a missing phone as an empty string. Submissions reach `webhook-server` as a
Jotform webhook (`POST /webhooks/jotform`, `multipart/form-data`), which
syncs SharePoint, emails Michael and relays the lead to the Clio Grow Lead
Inbox — no email parsing. Hidden fields `form_source=lehr-law-contact`,
`contract_version=3`, and `page` come from the embed URL's query string;
the server rejects a payload whose `form_source` is missing or
unrecognized. The form's custom CSS (Jotform builder → CSS) hides those
fields (`.jotform-form li.form-line.always-hidden { display: none !important; }`)
and pads the embedded form
(`html.isEmbeded .form-all { padding-bottom: 72px !important; }`), because
Jotform's fixed banner otherwise covers the submit button on phones; keep both
rules when changing the theme. Don't add that room in `js/jotform-embed.js`:
Jotform reports at least the frame's current height, so the frame would grow
on every message. For the same reason the iframe's `height` in `contact.html`
is a floor: keep it near the form's desktop height. When a `services.html` practice-card link adds
`?service=<product_code>` to the _page's own_ URL, `js/jotform-embed.js`
translates the code to its label via the contract table and passes it to
the form's `services` field, so the field arrives pre-selected (Jotform
prefills from the option label, not the code). This prefill is a UI
convenience only — it doesn't change the submission schema, so it doesn't
bump `contract_version`. **The intake flow maps the service label to its
stable `product_code` using the contract table.** On submit, Jotform's
Thank You redirect sends the visitor to `thank-you.html?lead=jotform`.
Michael reviews each request in Clio Grow and emails accepted clients a
scheduling link; that booking's confirmation redirect lands on
`booking-confirmed.html`. The standalone intake questionnaire is the **Jotform** form at
`INTAKE_FORM_URL` (`263411472337050`, the "100-Field Draft"; see the note
in `docs/jotform-questionnaire-setup.md` Form 1 on why not `263405479823060`). Nobody hand-assembles its link:
`lib/intake-invite.js` builds a prefilled one per client and fills a single
hidden field, `lead_id`. That value is not a GUID or a bare row ID but
`<itemId>.<exp>.<sig>`, an HMAC-signed SharePoint item ID with a 90-day TTL,
signed with a key derived from `JOTFORM_INTAKE_WEBHOOK_SECRET`. There is no
`matter` field. The earlier inline Tally contact form
(**tally.so/r/4ax92A**), the Tally questionnaire (**tally.so/r/q4MKYO**) and
v1 (Web3Forms email parsing) are all retired.

### 3.1 Client-facing Jotform forms

Every Jotform form a client can reach, in the order a client meets them.
Status is as checked through the Jotform connector on 2026-12-17; check
again before relying on it.

| Form                           | ID                | When the client gets it                                                                                                                        | How it is sent                                                                              | Read by                                   | Status  |
| ------------------------------ | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------- | ------- |
| Consultation request           | `261987912769074` | Anyone, on `contact.html`                                                                                                                      | Embedded by `js/jotform-embed.js`                                                           | `/webhooks/jotform` (`lib/jotform.js`)    | Enabled |
| Pre-consultation questionnaire | `263420162488053` | Optional, after booking a consultation: linked from `booking-confirmed.html`, prefilled from Calendly's redirect by `js/prep-questionnaire.js` | Link on the page                                                                            | Jotform only; no webhook in this repo     | Enabled |
| Intake questionnaire           | `263411472337050` | After the fee agreement is signed, when the row moves to `Engaged (Accepted)`                                                                  | Email from `lib/intake-invite.js` (`INTAKE_FORM_URL`), prefilled, with the signed `lead_id` | `/webhooks/jotform-intake` (receipt only) | Enabled |
| Social Security numbers        | `263405216042042` | With the intake invite, when `INTAKE_SSN_FORM_URL` is set                                                                                      | Link in the same email                                                                      | Jotform only (encrypted)                  | Enabled |

Retired and disabled: `263405479823060` (the 144-question questionnaire,
over the plan's element limit) and `263352708071051` (the first intake
form).

The pre-consultation and intake questionnaires overlap: both ask about
household, children, real estate and existing documents, so a client who
books and is then engaged answers those twice. Whether both stay is
**[D18]** in §14.

## 4. SharePoint structure

**As built (2026-12-09):** the site's structure is defined in
`ops/sharepoint/site.json` and applied by `ops/sharepoint/apply_site.py`; see
`docs/superpowers/specs/2026-12-09-sharepoint-site-design.md` for what exists
and what was left out. `Matter Tasks` and `Product Playbooks` are not built.

One **private** team site (e.g. "Lehr Law Practice"): restricted
membership, MFA enforced for members, audit logging on, external sharing
limited to the file-request mechanism in §8.

### 4.1 List: `Client Pipeline`

One row per **prospective matter** — not per person. Spouses/partners are
one matter with joint-client fields; a returning client gets a new row.
**Email identifies candidate matches only, never conclusively identifies a
matter.** As built, though, email is the _sole_ matcher for website messages,
chat leads and Calendly bookings (`findOpenItemByEmail`), and exactly one
match is updated in place without review. Multiple matches create **no task**:
the newest row's `Notes` gets `[NEEDS REVIEW: multiple open matters for this
email]` appended and the subject of Michael's email is prefixed
`[NEEDS REVIEW] `. A review task is still the intended design.

| Group               | Columns                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity            | `Title` ("Last, First — Product"), `LeadID` (GUID at first contact; **no code writes it**), `MatterID` (assigned at engagement), `FirstName`, `LastName`, `JointClientFirstName`, `JointClientLastName`, `Email`, `AlternateEmail`, `Phone`, `PreferredContactMethod`                                                                                                         |
| Intake/origin       | `Source` (Booking / Website Message / Phone / Referral), `DesiredProductCode`, `DesiredProductLabel`, `TallySubmissionID`, `InternetMessageID`, `CalendlyEventURI` (the column the booking path actually writes and filters on), `BookingAppointmentID`, `BookingServiceID`, `ReferralSource`, `InquiryReceivedAt`, `BookingLinkSentAt`, `BookingLinkSentBy` (Michael / Auto) |
| Status/control      | `Stage` (below), `StageChangedAt`, `PreviousStage`, `LastProcessedEventKey`, `LastActivityAt`, `ClosedReason`                                                                                                                                                                                                                                                                 |
| Consult/engagement  | `ConsultStart`, `ConsultEnd`, `ConsultTimeZone`, `ConsultLocationType`, `ConflictCheckStatus`, `ConflictCheckCompletedAt`, `EngagementDate`, `AgreementStatus` (Not sent / Sent / Signed), `ESignAgreementID`, `FeeQuoted`                                                                                                                                                    |
| Payment (manual v1) | `ClioMatterID`, `DepositStatus`, `DepositRequestedAt`, `DepositPaidAt`, `FinalPaymentStatus`, `FinalPaymentRequestedAt`, `FinalPaymentPaidAt`, `PaymentStatusConfirmedBy`, `PaymentStatusConfirmedAt`                                                                                                                                                                         |
| Timeline            | `Expedited`, `ExpeditedFeeConfirmed`, `TimelineVersion`, `TimelineGeneratedAt`, `TargetSigningDate`, `SigningStart`, `SigningEnd`, `SigningTimeZone`, `SigningLocation`, `RecalculateTimeline`                                                                                                                                                                                |
| Comms/nudges        | `OnboardingSent(At)`, `IntakeReceived(At)`, `IntakeNudgeCount`, `LastIntakeNudgeAt`, `AgreementNudgeCount`, `LastAgreementNudgeAt`, `NextAction`, `NextActionDue`                                                                                                                                                                                                             |
| Documents           | `ClientFolderURL`, `FileRequestURL`, `FileRequestClosedAt`, `Notes`                                                                                                                                                                                                                                                                                                           |

**Stages:** `New Inquiry → Booking Link Sent → Consult Scheduled → Consult Held → Intake Under
Review → Fee Agreement Draft → Fee Agreement Sent → Engaged (Accepted) → Drafting → Client Review
→ Signing Scheduled → Signed & Paid → Funding/Follow-up → Complete`.
Off-ramps: `Declined`, `No Response`, `Not a Fit`, `Consult Cancelled`.
The questionnaire goes out at `Engaged (Accepted)`, after the fee agreement is
signed (Michael, 2027-01-01), so `Intake Under Review` is no longer needed
between `Consult Held` and `Fee Agreement Draft`; it can be skipped.
`Booking Link Sent` is set by `webhook-server` when Michael approves a request
from his new-lead email, or when a request for the Complete Living Trust
Package alone is approved automatically. The stage engine has no handler for
it on purpose: nothing runs until the client books.

The automatic path has four further preconditions that sentence hides: the
source must be Jotform (never Tally or chat), `LEAD_ACK_ENABLED` must be true
because the link travels inside that email, the sync must have landed on
exactly one item, and all four approval variables must be set
(`CALENDLY_API_TOKEN`, `CALENDLY_EVENT_TYPE_URI`, `APPROVAL_SIGNING_SECRET`,
`PUBLIC_BASE_URL`) or the whole approval feature, Michael's manual Approve
button included, is absent. The stage only advances from `New Inquiry`.

Index `Email`, `Stage`, `NextActionDue`. List **versioning** is worth having
for its own sake, but the stage engine does not depend on it: as built, change
detection is a `Stage` versus `PreviousStage` comparison on a Graph delta
query.

### 4.2 List: `Pipeline Activity` (append-only audit + idempotency ledger)

`ActivityID`, lookup to the pipeline item, `EventType`, `EventSource`,
`EventTimestamp`, `ActorOrFlow`, `CorrelationID`, `EventKey`, `Summary`,
`Outcome`, `ErrorDetails`. The stage engine checks `EventKey` here before
acting. "Every flow writes here" is the intent, not the state: as built only
the stage engine and the questionnaire receipt call `recordActivity`, and the
website-message, chat-lead, Calendly and approval paths write nothing. This — not the `Notes` field — is the audit
trail a human can read top to bottom.

### 4.3 List: `Matter Tasks`

`TaskID`, pipeline lookup, `ProductCode`, `TemplateTaskCode`,
`TimelineVersion`, `TaskName`, `DueDate`, `Status` (Not started / Waiting
on client / Done), `OwnerType` (Michael / Client — "Client" means _waiting
on the client_, it does not grant list access), `AssignedTo`,
`CalendarEventID`, `CompletedAt`, `ManualOverride`, `OverrideReason`.

### 4.4 List: `Product Playbooks` (configuration)

`ProductCode`, `PlaybookVersion`, `TemplateTaskCode`, `TaskName`,
`OffsetDays`, `ExpeditedOffsetDays`, `OwnerType`, `CreateCalendarEvent`,
`CalendarShowAs` (Free / Tentative / Busy), `ClientVisible`, `Sequence`,
`Active`.

Timelines are data-driven: Michael edits durations here, not inside flows.
**Playbooks are versioned** — editing rows creates a new `PlaybookVersion`;
timelines already issued to clients never silently change. Example rows for
`TRUST_PACKAGE` (illustrative; Michael sets real numbers, and expedited
offsets stay internal until the expedited offer is defined **[D16]**):

| Seq | TemplateTaskCode | Task                       | Offset | Expedited | Calendar   | ClientVisible |
| --- | ---------------- | -------------------------- | ------ | --------- | ---------- | ------------- |
| 1   | `SEND_INTAKE`    | Send intake questionnaire  | 0      | 0         | No         | Yes           |
| 2   | `DESIGN_MEETING` | Design meeting             | 10     | 4         | Yes (Busy) | Yes           |
| 3   | `DRAFTS_OUT`     | Drafts to client           | 24     | 10        | No         | Yes           |
| 4   | `REVISIONS_DONE` | Revisions complete         | 31     | 14        | No         | Yes           |
| 5   | `ARRANGE_NOTARY` | Arrange notary & witnesses | 33     | 15        | No         | No            |
| 6   | `SIGNING`        | Signing ceremony           | 38     | 17        | Yes (Busy) | Yes           |
| 7   | `FUNDING_CHECK`  | Funding follow-up          | 68     | 45        | No         | Yes           |

### 4.5 Document library: `Clients` (the client parcel)

- Major **versioning on** — documents are tracked as they change over time;
  a "Recently modified" view gives Michael the pulse across all matters.
- Folder per matter named `MatterNumber - ShortName` (no full names or
  legal narratives in URLs), cloned from a `_Template` folder:
  `01 Intake / 02 Engagement and Fees / 03 Drafts / 04 Executed Documents /
05 Funding and Transfers / 06 Correspondence`, with product-specific
  staged placeholder docs under `_Template/<ProductCode>/`.
- **Prove the cloning method** before relying on it: standard SharePoint
  copy actions do not reliably clone nested folder trees; the fallback is a
  flow that enumerates the template and recreates folders/files (or a
  "Send an HTTP request to SharePoint" action). Test with the real
  template.
- Retention per Michael's client-file policy **[D13]**; sensitivity labels
  if licensed.

## 5. Power Automate flows

All standard connectors — no Premium license required. **Every flow uses
the same skeleton:** validate trigger → establish correlation ID → check
idempotency (stored IDs / `EventKey` in Pipeline Activity) → main actions
in a Try scope → record success in Pipeline Activity → Catch scope on
failure/timeout → record sanitized error → notify Michael minimally → mark
the record for retry or manual review.

**Retry rules (apply to every flow):** never create a second matter, task,
or calendar event when a stored ID or deterministic key already exists;
never resend a client-facing email because a later unrelated action failed;
Michael can retry a failed step without replaying the whole lifecycle.

### Flow A — Booking created

Trigger: Bookings "When an appointment is created" (shared page mailbox).

1. Idempotency: skip if `BookingAppointmentID` already recorded.
2. Map the custom-question product label → `DesiredProductCode`.
3. Search `Client Pipeline` for open items matching the customer email:
   none → create (Stage `Consult Scheduled`, new `LeadID`); exactly one →
   update it; multiple → create a **review task** for Michael instead of
   guessing.
4. Store `ConsultStart/End/TimeZone`, `BookingServiceID`, location.
5. Send the acknowledgment email: confirmation recap, link to
   [what-to-expect.html](https://www.lehr-law.com/what-to-expect.html)
   (the onboarding content), what-to-bring summary. Set `OnboardingSent`.
6. Do **not** create a calendar event — Bookings already did.
7. Log to Pipeline Activity.

As built for Calendly (2026-12-15): each single-use link carries a signed
tag for its pipeline row in `utm_content` (`lib/booking-approval.js`), which
Calendly returns in the webhook's `tracking`. A booking with a valid tag
updates that row even when the client typed another email, and notes the
address they booked with. Without a valid tag (an expired or edited one, a
closed row, or a booking not made through our link), step 3's email match
applies.

### Flow B — Booking updated

Trigger: Bookings "When an appointment is updated".
Match by `BookingAppointmentID`; update schedule fields and any pending
reminders; notify Michael if a material field changed; **no** duplicate
new-booking acknowledgment; log old → new schedule summary.

As built for Calendly (2026-12-15): a reschedule arrives as `invitee.canceled`
with `rescheduled: true` plus `invitee.created` with `old_invitee`, in either
order. The canceled half sends nothing and leaves the row's Stage alone; the
created half moves the row's time and emails Michael "Rescheduled" with the
old and new times.

### Flow C — Booking cancelled

Trigger: Bookings "When an appointment is cancelled".
Match by `BookingAppointmentID`; set Stage `Consult Cancelled` with a
`NextAction` for follow-up; cancel pipeline-created reminders; keep the
lead row; send a rebooking link only if Michael approves that policy
**[D6]**; log.

As built for Calendly: until D6 is decided, the cancellation alert tells
Michael the client's single-use link is spent and that a new one has to be
sent by hand.

### Flow D — Website message intake

Trigger, as designed: a Tally webhook or the native Relay.app "new Tally
submission" trigger on form `4ax92A`. **As built** it is
`POST /webhooks/jotform` from Jotform form `261987912769074`, the form
`contact.html` embeds; `/webhooks/tally` is retired and answers `410 Gone`. A third source the steps below do not cover,
`POST /api/chat-lead` (Website Assistant), runs the same sync and relay.
Structured JSON either way, with no email parsing.

1. **Validate the payload:** `form_source = lehr-law-contact` and a known
   `contract_version`, all required fields present, and `Service needed`
   maps to a code in the §3 contract table. Reject anything else into the
   error path — never silently drop.
2. Idempotency: skip if this Tally `submissionId` (stored as
   `TallySubmissionID`) was already processed.
3. Map the `Service needed` label → `DesiredProductCode` via the contract
   table; keep the label as `DesiredProductLabel`.
4. Same match/create logic as Flow A → Stage `New Inquiry`,
   Source `Website Message`.
5. Acknowledgment to the client from michael@lehr-law.com: "received,
   here's what happens next" + link to what-to-expect.html + **the booking
   link** (converting message-senders into booked consults is the single
   biggest service win).
6. Notify Michael (Teams/mobile) with a summary — no need to read raw
   form notifications.
7. **Error path:** log a Pipeline Activity error, flag the submission
   `[NEEDS MANUAL ENTRY]`, notify Michael with minimal detail, send no
   acknowledgment. (Submissions also remain visible in the Tally
   dashboard as a backstop.)

**As built, steps 1, 2, 5, 6 and 7 all differ.** Read this, not the list
above, for current behaviour:

- **Validation (1)** enforces only `form_source = lehr-law-contact` and the
  form ID. `contract_version` is read, logged and forwarded but **never
  validated**. An unknown or missing service label is **not rejected**:
  `service` falls back to the string `"(not specified)"` and the row is
  written with an empty `DesiredProductCode`. On a multi-select only the
  **first** label matching the contract becomes
  `DesiredProductCode`/`DesiredProductLabel`; the rest reach Michael's email
  and the Clio note only.
- **Idempotency (2)** skips only the **Clio Grow** submit. Michael's
  notification is re-sent unconditionally, and with `LEAD_ACK_ENABLED=true`
  so is the client acknowledgment. The duplicate check also works only when
  exactly one open row matches by email, so a redelivery after the row closed
  creates a second row.
- **The acknowledgment (5)** carries **no booking link** by default. It
  promises a reply within the reply time and says Michael will email a link
  to choose a time. A booking link appears in it only on the auto-approval
  path.
- **Michael's notification (6)** is an email through Graph `/sendMail` from
  the `MICHAEL_EMAIL` mailbox. There is no Teams integration.
- **The error path (7)** writes nothing to `Pipeline Activity`, and sets no
  `[NEEDS MANUAL ENTRY]` flag; that string belongs to the questionnaire
  receipt. A rejected Jotform payload 400s and emails
  `[ALERT] Jotform submission rejected`. A rejected Tally payload 400s and
  sends **no alert at all**. A _sync_ failure, as opposed to a validation
  failure, emails `[ALERT] SharePoint sync failed` and the client
  acknowledgment **is still sent**. The backstop is the Jotform submission
  table, not Tally's.

The companion **questionnaire flow** is
`POST /webhooks/jotform-intake` (`lib/intake-receipt.js`). It matches the row
**only** by the signed `lead_id` token: there is deliberately no lookup by
email address, and the submitted email is a second check against the row's
`Email` rather than a way of finding it. A submission whose token is missing,
expired or forged is emailed to Michael as `[NEEDS MANUAL ENTRY]` and nothing
is written. It sets `IntakeReceived` and `IntakeReceivedAt`, and files
**nothing**: the answers stay in Jotform.

Before building, submit the real form once and keep a **sanitized
fixture** of the actual webhook payload. Test against: all fields
present; blank phone; multiline message; special characters and
non-ASCII names; long message; duplicate delivery; payload with missing
`form_source` (must be rejected).

### Flow E — Stage engine

Trigger, **as built**: a Microsoft Graph change-notification subscription
(`lib/subscriptions.js`) delivering to `POST /webhooks/graph-pipeline`, which
runs one `/items/delta` query per notification batch (with 410 Gone resync),
compares `Stage` against `PreviousStage` as both the transition test and the
self-write guard, and serialises with an **in-process per-item lock**
(`lib/pipeline-item-lock.js`). List versioning, the "Get changes" action and
trigger concurrency control play no part. The deterministic event key and the
`Pipeline Activity` `EventKey` pre-check below _are_ as described.

Trigger, as designed: SharePoint "When an item is modified" on
`Client Pipeline`, with **loop and duplicate protection**:

- List versioning on; use **"Get changes for an item or a file (properties
  only)"** with the trigger-window tokens and proceed only if `Stage` (or
  `RecalculateTimeline`) actually changed.
- Concurrency control on the trigger (degree 1) to serialize rapid edits.
- Deterministic event key `ItemID|Stage|TimelineVersion`; skip if that key
  already exists in Pipeline Activity; write the completion record only
  after all critical actions succeed.
- Reference:
  <https://learn.microsoft.com/en-us/sharepoint/dev/business-apps/power-automate/sharepoint-connector-actions-triggers>

`Switch` on the new Stage:

- **`Consult Held`** → email Michael that the fee agreement is next. Nothing
  goes to the client.
- **`Engaged (Accepted)`, questionnaire** → send the intake questionnaire
  (moved here from `Consult Held` on 2027-01-01). **As built** it is a
  Jotform, not a Microsoft Form; the send is gated on `INTAKE_INVITE_ENABLED`
  **and** `INTAKE_FORM_URL`, and with either unset Michael gets a manual
  reminder email instead. An optional encrypted SSN form is linked alongside
  it when `INTAKE_SSN_FORM_URL` is set. **No task is created** in any list,
  and responses are not filed anywhere. Michael is emailed on this
  transition either way.
- **`Fee Agreement Draft`** (added 2026-12-12, **as built**) → fill
  Michael's Single or Joint template from the item and email him the Word
  and PDF draft with a review checklist. Nothing goes to the client; he
  sends it from Clio and sets `Fee Agreement Sent` himself. Gated on
  `FEE_AGREEMENT_DRAFTS_ENABLED` and both template paths; with either unset
  he gets a reminder to draft by hand. See
  [`docs/superpowers/specs/2026-12-12-fee-agreement-drafts-design.md`](superpowers/specs/2026-12-12-fee-agreement-drafts-design.md)
  and [`docs/fee-agreement-template.md`](fee-agreement-template.md).
- **`Fee Agreement Sent`** → send the fee agreement + engagement letter
  through the Adobe Acrobat Sign or DocuSign connector **[D11]** with
  merged fields (names, product, `FeeQuoted`, deposit per the fee
  agreement). A companion flow on the vendor's "agreement completed"
  trigger saves the signed PDF to `02 Engagement and Fees`, sets
  `AgreementStatus = Signed` + `ESignAgreementID`, and notifies Michael to
  send the Clio deposit request.
- **`Engaged (Accepted)`, folder** — **As built (2026-12-12):** the client
  folder. The stage engine makes `MatterID - LastName` in `Clients` with
  `_Template`'s numbered subfolders recreated by name (not copied), writes
  `ClientFolderURL` and emails Michael. Gated on `CLIENT_FOLDERS_ENABLED`;
  off, he gets a reminder. The §6 gate below is **not** enforced yet [D7,
  D8]; timelines, `Matter Tasks` and the welcome email are not built. See
  `webhook-server/README.md` → Client folders. As designed: **gated, see §6.** Then: assign `MatterID`;
  create the client folder from `_Template` (write `ClientFolderURL`
  back); read the active playbook for the product and generate the
  timeline (§7); create `Matter Tasks` rows and calendar events; send the
  client a welcome email with their **personal timeline** (client-visible
  tasks only) — the single highest perceived-service moment in the
  pipeline.
- **`Signing Scheduled`** → confirmation email with date/location,
  **product-specific signing requirements** (§10.1): valid photo ID for
  the notary, witness arrangements; second-payment instructions per the
  fee agreement (Clio payment link or bring-a-check) **[D9/D10]**.
  Reminders at T-3 and T-1 days via the scheduled checker — **not**
  `Delay until` (flow runs are limited to 30 days:
  <https://learn.microsoft.com/en-us/power-automate/limits-and-config>).
- **`Signed & Paid`** → thank-you email + funding instructions (reuse the
  site's trust-funding checklist content) + `05 Funding` tasks + 30/60-day
  check-in reminders.
- **`Declined` / `Not a Fit`** → approved close-out template **[D17]**;
  suppress all nudges.

### Flow F — Daily digest (the "less admin" flow)

Scheduled, weekday mornings. One email/Teams message with:

1. Due today, 2. Overdue, 3. Consultations in the next two business days,
2. Waiting on client, 5. Waiting on Michael, 6. Unprocessed flow errors,
3. Stale matters (no activity in N days), 8. Unmatched booking/Tally
   records.

Keep confidential detail out of push notifications — link to the secured
list item instead. Michael runs his day from this digest, not his inbox.

> **Implemented in `webhook-server` (2026-12-07):** `webhook-server/lib/daily-digest.js`
> runs the weekday morning digest directly against SharePoint via Microsoft Graph
> (gated by `DAILY_DIGEST_ENABLED`), paired with one-click Decline (`/decline/:itemId`).
> See [`docs/superpowers/specs/2026-12-07-daily-digest-and-decline-design.md`](superpowers/specs/2026-12-07-daily-digest-and-decline-design.md)
> and [`webhook-server/README.md`](../webhook-server/README.md).

### Flow G — Client nudges

Scheduled checker (not per-item delays): intake not received N days after
it is sent; agreement sent but unsigned after N days (the e-sign
vendor's own reminders may cover this). Controls: max nudge count (2),
minimum interval, last-nudge timestamp, stop conditions (stage moved on,
matter closed/declined), a manual suppression flag, and an activity-log
entry per nudge.

**As built (2026-12-15), off until `CLIENT_NUDGES_ENABLED` [D17]:**
`webhook-server/lib/client-nudges.js` reminds the client about an unbooked
booking link (3 and 6 business days after `BookingLinkSentAt`, each with a new
tagged single-use link) and an unreturned questionnaire (5 and 10 business
days after `OnboardingSentAt`). Agreement reminders are not built; the e-sign
vendor's own may cover them. The count, last-nudge time and send-once record
are `Pipeline Activity` rows (EventKey `nudge:<kind>:<itemId>:<n>`), so the
§4.1 nudge columns are not used. The suppression flag is `[NO NUDGE]` in
Notes. Nothing sets `No Response`. Details: `webhook-server/README.md`.

### Operational dashboard (SharePoint views)

Automation errors · unmatched booking events · unprocessed Tally submissions
· stage-not-processed · timeline generation incomplete · missing client
folder · missing next action · file request still open after intake ·
engagement gate failures.

## 6. Engagement gates

`Engaged (Accepted)` is a **gate, not a free choice**. The stage engine
verifies before running the engagement actions, and reverts the stage with
a notification if unmet:

- `ConflictCheckStatus = Cleared` (procedure defined by Michael **[D7]** —
  and a _preliminary_ conflict check happens **before** detailed
  confidential intake: basic inquiry → preliminary conflict info →
  conflict review → consultation → fee agreement → engagement → detailed
  intake)
- `AgreementStatus = Signed`
- Payment state per Michael's engagement definition **[D8/D9]** (signed
  agreement only vs + deposit vs + conflict check)
- `DesiredProductCode` is an approved code; `EngagementDate` set;
  joint-client fields resolved where applicable

An intentional override is allowed only with `OverrideReason` filled in,
and it is activity-logged.

## 7. Timeline generation and recalculation

**Generate (on engagement):** read the active `PlaybookVersion` for the
product; stamp `TimelineVersion` on the item; compute due dates =
`EngagementDate` + `OffsetDays` (or `ExpeditedOffsetDays` when
`Expedited = Yes` and `ExpeditedFeeConfirmed = Yes`); **upsert** tasks
keyed `ItemID + TemplateTaskCode + TimelineVersion`; create calendar
events only for rows with `CreateCalendarEvent = Yes`, storing each
`CalendarEventID`; build the client-facing timeline from `ClientVisible`
rows only.

**Recalculate (expedited upgrade, reschedule):** triggered by the
`RecalculateTimeline` toggle. Preserve completed tasks and manual
overrides; update unfinished system-generated tasks; update existing
calendar events **by stored event ID** (never create duplicates); cancel
obsolete events; increment `TimelineVersion` only when intentionally
issuing a new version; **preview the diff to Michael before any revised
timeline goes to the client.**

**Calendar restraint:** calendar events only for consultations, design and
review meetings, signing ceremonies, statutory/court deadlines, and blocks
Michael explicitly asks for **[D15]** — with a defined show-as. Routine
checklist work lives in `Matter Tasks` and the digest, not on the
calendar.

## 8. Security, confidentiality, governance

- **Minimum necessary intake:** the public form and Bookings questions
  never solicit asset detail, beneficiaries, disputes, health information,
  or adverse parties. (The site form now carries a visible notice to that
  effect — wording pending Michael's approval **[D17]**.)
- **Client document upload:** OneDrive/SharePoint **file requests** — one
  unique link per matter, pointing at that matter's `01 Intake` folder,
  sent only to a verified address, closed after intake
  (`FileRequestClosedAt`), creation/closure logged. Uploaders can't see
  folder contents, but uploader identity is not validated — confirm
  identity for sensitive submissions. Never one shared intake folder.
  Treat _automated_ link creation as unproven until a supported action is
  confirmed; manual link creation is the v1 default. Policy draft:
  [`docs/external-upload-policy.md`](./external-upload-policy.md) (**[D14]**).
  Reference:
  <https://support.microsoft.com/en-us/onedrive/create-a-file-request>
- **Cal Bar technology duty:** document authorized users, MFA, device
  security, sharing restrictions, retention/destruction **[D13]**,
  backup/recovery, breach response, vendor review, and access removal on
  offboarding. See the State Bar's electronic-files resources and Formal
  Opinion 2020-203.
- **Flow ownership and continuity:** every production flow has a primary
  owner and a co-owner; connection references documented; credential
  rotation and flow export/backup procedures written down; failure alerts
  route to a monitored address. No critical flow depends on a single
  personal connection.

## 9. Clio boundary (v1)

- **System of record split:** the SharePoint list is the operational
  pipeline; **Clio is billing, payments, and trust accounting.** No native
  Clio ↔ Power Automate connector exists — v1 keeps payment steps manual:
  Michael sends Clio payment requests and records
  `DepositStatus`/`FinalPaymentStatus` (+ `PaymentStatusConfirmedBy/At`)
  on the pipeline item. `ClioMatterID` correlates the two systems.
- **Client funds:** Michael configures Clio payment destinations and
  payment-request procedures according to the signed fee agreement,
  California Rule of Professional Conduct 1.15 (including its advance
  flat-fee provisions), and his client-trust-accounting practices
  **[D10]**. The automation never decides whether funds belong in trust or
  operating accounts, and never treats payment as implying engagement on
  its own **[D8]**.
- **Clio Manage payment sync (built 2026-12-12, off until configured):**
  `webhook-server` reads the Clio Manage API directly (no Power Automate or
  Zapier). A matter created in Clio is linked to the open pipeline item with
  the matter client's email by writing `ClioMatterID`; a bill on that matter
  reaching `paid` sets `DepositStatus` (first paid bill) or
  `FinalPaymentStatus` (the next) to `Paid`, with the date and the Clio bill
  ID, and `PaymentStatusConfirmedBy = Clio (automatic)`. It never writes to
  Clio and never changes `Stage`; every ambiguous case (no match, several
  matches, a bill across several matters, a third payment) is an email to
  Michael instead of a write. It watches bills, not Clio Payments records,
  because the payments endpoint only returns payments made through links the
  app created. Gated on `CLIO_CLIENT_ID`, `CLIO_CLIENT_SECRET`,
  `CLIO_REFRESH_TOKEN` and `PUBLIC_BASE_URL`; setup is in
  `webhook-server/README.md`. A bill that stops being paid (payment
  deleted, bill voided or deleted) is taken back off the item, from its
  webhook or, since Clio sends none for a deleted payment, a 12-hour
  re-check. Tested end to end against Michael's live Clio on 2026-12-12
  ($1 invoice, manual payment). Trust requests are out of scope: Michael
  does not take payments into trust.
- **Requested (built 2026-12-12):** a bill issued on a linked matter
  (`awaiting_payment`) sets the first unpaid slot to `Requested`, quietly; it
  never moves a slot back from `Paid`. Linking a matter also fills an empty
  `MatterID` with Clio's matter number, which names the client folder.
- **Still manual:** `DepositRequestedAt`/`FinalPaymentRequestedAt` (not on
  the live list; nothing writes them), and deciding which payment is the
  deposit when the first-then-next rule is wrong.

`Signed & Paid` stays Michael-asserted: the sync records payment, and the
stage change remains his.

## 10. Legal execution notes (for Michael's review)

### 10.1 Signing requirements are product-specific

Create signing task templates per product/document type, each approved by
Michael **[D12]**. General references (verify current law before use):

- California wills: at least two witnesses (Prob. Code § 6110)
- Power of attorney: notary acknowledgment **or** two qualifying
  witnesses (Prob. Code § 4121)
- Advance health care directive: notary or two qualifying witnesses, with
  additional rules for electronic directives (Prob. Code § 4673)

The signing-confirmation email pulls the requirements for the matter's
product (IDs for the notary, witness logistics) from these templates —
never a generic "notary + two witnesses" line.

### 10.2 E-signature scope

Adobe Acrobat Sign and DocuSign (standard Power Automate connectors;
vendor subscription required **[D11]**) are used for the **fee agreement
and engagement letter only**. This workflow does not extend to executing
wills, trusts, POAs, or directives — those follow §10.1 in person.

## 11. Known gaps / needs definition

| #   | Gap                                                                     | v1 handling                                                                                                                                                                                                                                                                                                                       |
| --- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1  | Personal booking page can't trigger flows                               | Build shared page first (§2) — blocks Flow A/B/C                                                                                                                                                                                                                                                                                  |
| G2  | ~~The "detailed questionnaire" exists only on paper~~ **Built**         | It is Jotform `263411472337050` (`INTAKE_FORM_URL`), sent by `lib/intake-invite.js` and acknowledged by `POST /webhooks/jotform-intake`. Not a Microsoft Form, and responses are **not** filed to `01 Intake`: that folder does not exist until `Engaged (Accepted)`. Still gated on `INTAKE_INVITE_ENABLED` + `INTAKE_FORM_URL`. |
| G3  | ~~Clio has no Power Automate connector~~ **Bypassed**                   | `webhook-server` calls the Clio Manage API itself (§9); off until the `CLIO_*` variables are set                                                                                                                                                                                                                                  |
| G4  | Payment not machine-visible                                             | Visible once the Clio sync is configured (§9); `Signed & Paid` stays Michael-asserted                                                                                                                                                                                                                                             |
| G5  | Expedited service undefined (no pricing/SLA anywhere)                   | `Expedited` stays internal until **[D16]**; playbook has the column ready                                                                                                                                                                                                                                                         |
| G6  | Conflict-check procedure undocumented                                   | Gate exists (§6); Michael defines procedure **[D7]**                                                                                                                                                                                                                                                                              |
| G7  | Secure upload not automated                                             | Manual per-matter file-request links (§8)                                                                                                                                                                                                                                                                                         |
| G8  | Notary/witness logistics untracked                                      | Playbook rows `ARRANGE_NOTARY` etc. (§4.4, §10.1)                                                                                                                                                                                                                                                                                 |
| G9  | ~~Email parsing is format-fragile~~ **Gap closed**                      | There is no email parsing anywhere in the service; the v1 Web3Forms path that needed it is retired (§3). Webhooks deliver structured JSON. This row describes a risk that no longer exists.                                                                                                                                       |
| G10 | Privacy-policy/disclaimer pages may need updates for the new data flows | Flagged for lawyer review — not edited by this project                                                                                                                                                                                                                                                                            |
| G11 | Site funding checklist stores to localStorage only                      | Post-signing funding tracked via `Matter Tasks`; deeper integration later                                                                                                                                                                                                                                                         |

## 12. Build order and exit criteria

| Phase | Contents                                                                                                       | Exit criterion                                 |
| ----- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| 0     | Decisions D1–D17; M365 readiness checklist (§13)                                                               | All foundational decisions documented          |
| 1     | Website changes (this repo)                                                                                    | Branch preview approved; PR merged             |
| 2     | SharePoint site, lists, library, views, indexes; shared Bookings page; permissions, flow owners, alert routing | Test records can be created safely and audited |
| 3     | Flows A–D + failed-parse queue + acknowledgments                                                               | Repeated test events create no duplicates      |
| 4     | Flow E: gates, e-sign, folders, timelines, recalculation                                                       | Every stage idempotent and recoverable         |
| 5     | Flows F–G, signing reminders, funding follow-up, error dashboard, flow backup docs                             | Michael operates from the digest               |
| 6     | Later: Clio automation, digital intake generation, file-request lifecycle automation, client portal, reporting | Scoped separately                              |

**Test matrices** (minimum): Flow D parser fixtures (§Flow D list);
Bookings create/update/cancel/duplicate-delivery/missing-answer/timezone;
stage engine double-event, two rapid edits, self-update, partial failure
after task creation, partial failure after calendar creation,
recalculation preserving completed tasks and updating (not duplicating)
events, closed matters receiving no nudges; security — unauthorized user
blocked from site and library, file-request link cannot list folder
contents and can be closed, error notifications contain no unnecessary
client details, removing a flow owner doesn't disable production flows.

## 13. M365 readiness checklist (verify before Phase 2)

Nothing about the tenant has been verified yet. Confirm: tenant and
primary domain; Michael's license; Bookings enabled by policy; shared
Bookings page created and Michael assigned Bookings administrator;
Bookings business SMTP address recorded; Power Automate environment
chosen; private SharePoint team site; Exchange mailbox for
michael@lehr-law.com; flow owner and co-owner accounts; Adobe Sign or
DocuSign account and template features; DLP policies reviewed; external
sharing / anonymous upload policy approved; MFA on all admin and
flow-owner accounts.

## 14. Decisions for Michael

1. **[D1]** Reconcile the legacy `ohdaveed/michael-lehr-law` repository:
   its recent commits ("Complimentary Consultation" wording, Elder Law
   removed, Trust Funding added, Azure Static Web Apps workflow) diverge
   from this production repo. Align or archive it so there is one source
   of truth.
2. **[D2]** "Free" vs "Complimentary" consultation wording. **Decided
   (Michael, 2026-04-18 "Website Feedback & More"):** "Complimentary", with
   "Free" used at most once. The site keeps it only on the homepage hero
   button; `tests/e2e/consultation-wording.spec.js` enforces this.
3. **[D3]** Final product inventory; is Trust Funding a selectable product
   or a supporting service?
4. **[D4]** ~~Does Elder Law remain a selectable option?~~ Decided 2026-12-07: removed in contract v3.
5. **[D5]** Keep "Not sure yet / another need" combined, or split?
6. **[D6]** Consultation duration, buffer, locations, cancellation window;
   rebooking-after-cancellation policy.
7. **[D7]** Preliminary conflict-check procedure and when it runs.
   _Decided 2026-12-19, in part:_ trust-package auto-approval stays off
   (`AUTO_APPROVE_ENABLED` unset). Michael approves every request by hand, so
   his review comes before any booking link. The conflict-check procedure
   itself is still open.
   _Decided 2027-01-01, in part:_ the request form no longer asks for a spouse
   or partner's name; Michael asks for it before the consultation.
8. **[D8]** When does a prospect become "engaged" (signed agreement only /
   - deposit / + conflict check)?
9. **[D9]** Deposit and final-payment requirements per product.
10. **[D10]** Clio trust vs operating account procedure under the fee
    agreement (Rule 1.15).
11. **[D11]** E-signature vendor (Adobe Sign vs DocuSign) and plan; which
    documents are e-signed.
12. **[D12]** Product-specific witness and notary arrangements (who
    provides the notary; witness sourcing).
13. **[D13]** Client-file retention and destruction policy.
14. **[D14]** External upload and sharing policy (file requests) — draft in
    [`docs/external-upload-policy.md`](./external-upload-policy.md).
15. **[D15]** Which milestones belong on the calendar, and their show-as
    status.
16. **[D16]** Expedited-service pricing and service-level commitment.
17. **[D17]** Approved templates: acknowledgment, reminder, nudge,
    decline/close-out emails; the form confidentiality notice; Bookings
    page notices. Decline emails (Templates A and B in
    `docs/michael-email-copy-review.md` §3) approved 2026-12-18 and live.
18. **[D18]** The pre-consultation questionnaire (`263420162488053`) and
    the intake questionnaire (`263411472337050`) both ask about household,
    children, real estate and existing documents (§3.1). Keep both, drop
    the pre-consultation one, or have the intake form skip what the client
    already answered?
    _Decided 2026-12-19:_ keep both, and trim the overlapping questions from
    one of them. Which form loses them is still to choose; the trim is a
    by-hand edit in the Jotform builder.
