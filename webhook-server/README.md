# Lehr Law — Webhook Server

Receives Jotform consultation requests, Tally contact form submissions,
Calendly booking events, Website Assistant chat leads, and Microsoft Graph
change notifications. Validates each payload, sends Michael an email
notification, forwards Jotform, Tally and chat leads to Clio Grow, syncs
prospective-matter data into SharePoint, and optionally forwards webhook JSON
to a downstream URL (Power Automate, Relay.app, Zapier, etc.).

---

## Endpoints

| Method | Path                       | Description                                                                |
| ------ | -------------------------- | -------------------------------------------------------------------------- |
| GET    | `/`                        | Health check                                                               |
| POST   | `/api/chat-lead`           | Website Assistant guided concierge lead submission                         |
| POST   | `/webhooks/tally`          | Retired — always `410 Gone`                                                |
| POST   | `/webhooks/jotform`        | Jotform consultation request submission                                    |
| POST   | `/webhooks/calendly`       | Calendly invitee.created / invitee.canceled                                |
| POST   | `/webhooks/graph-pipeline` | Microsoft Graph change notifications for the Client Pipeline list (Flow E) |
| GET    | `/approve/:itemId`         | One-click approval: confirmation page (sends nothing)                      |
| POST   | `/approve/:itemId`         | One-click approval: sends the client a single-use booking link, once       |
| GET    | `/decline/:itemId`         | One-click decline: confirmation form (sends nothing)                       |
| POST   | `/decline/:itemId`         | One-click decline: closes item in SharePoint and optionally emails client  |
| POST   | `/webhooks/clio`           | Clio Manage webhooks: matter created, bill state changed                   |
| GET    | `/oauth/clio/start`        | One-time Clio authorization (only while `CLIO_REFRESH_TOKEN` is unset)     |
| GET    | `/oauth/clio/callback`     | Clio's redirect back; shows the refresh token once                         |

- `POST /webhooks/tally` — **retired.** Always `410 Gone` with
  `{"error":"Tally webhook retired"}`. It parses nothing and has no side
  effects: no SharePoint row, no email, no Clio Grow submit. Both Tally forms
  are decommissioned.
- `POST /webhooks/jotform?token=<JOTFORM_WEBHOOK_SECRET>` — Jotform
  consultation request form (`261987912769074`). Jotform sends
  `multipart/form-data` (100 kb limit) and cannot sign its webhooks, so the
  shared secret rides in the `token` query parameter and is compared in
  constant time; with `JOTFORM_WEBHOOK_SECRET` unset every request gets `401`.
  The `formID` must equal `JOTFORM_FORM_ID` and the hidden field `form_source`
  must be `lehr-law-contact`, or the request is rejected with `400`. The form's
  hidden-field defaults are `form_source=lehr-law-contact`, `contract_version=3`
  and `page=contact`; the website AI agent submits with `page=ai-agent`. A valid
  submission goes through the same background work as Tally: SharePoint sync,
  Michael's notification email, Clio Grow Lead Inbox (source `"Website
Consultation Request"`), and the optional `DOWNSTREAM_URL` forward. If Clio
  Grow fails, Michael gets an `[ALERT] Clio Grow sync failed` email. Jotform
  submission IDs are stored in the SharePoint column `TallySubmissionID`, so
  dedupe works (the column name is historical).
- `POST /api/chat-lead` — Browser-facing endpoint for the Website Assistant
  drawer on `www.lehr-law.com`. Enforces an origin allowlist
  (`CHAT_ALLOWED_ORIGINS`), a strict per-IP rate limit (10 requests per 15
  minutes), Zod validation (`lib/schemas.js`), and a silent honeypot check,
  then delivers leads to Michael's email (`lib/mailer.js`), Clio Grow Lead
  Inbox (`lib/clio-grow.js`), and SharePoint (`lib/pipeline-sync.js`).
- `POST /webhooks/graph-pipeline` — Microsoft Graph change notifications
  for the SharePoint Client Pipeline list (Flow E stage engine). Handles
  the subscription validation handshake (`?validationToken=...`) and
  rejects any notification whose `clientState` doesn't match
  `GRAPH_SUBSCRIPTION_CLIENT_STATE`.

---

## Deploy to Railway

The server must run continuously as a **single instance**. It renews the
Microsoft Graph subscription on a 12-hour timer, and both that timer and the
in-process lock in `lib/pipeline-item-lock.js` assume one process, so do not
scale it past one replica or use a host
that sleeps when idle. Railway's Free plan lets idle apps sleep, so use the
Hobby plan or higher ($5/month including $5 of usage, per Railway's pricing
page in December 2026).

Node comes from `engines` in `package.json` (22.x, the version CI tests on);
confirm the build log shows Node 22.

### 1. Create a Railway project

```bash
# Install Railway CLI (once)
npm install -g @railway/cli

# Log in
railway login

# From the webhook-server/ directory:
railway init          # creates a new project
railway up            # deploys the server
```

Alternatively, go to [railway.com](https://railway.com), click **New Project →
Deploy from GitHub repo**, and point it at `ohdaveed/michael3.0`. Then, in the
service's **Settings**:

- **Root Directory:** `/webhook-server`
- **Start Command:** `npm start`
- **Healthcheck Path:** `/`
- **Restart Policy:** On Failure
- **Replicas:** 1, with **Serverless / app sleeping** off

Set these in the dashboard rather than a `railway.json`: Railway has
deprecated config-as-code, and new services can no longer opt in to it.

### 2. Set environment variables in Railway

In the Railway dashboard → your project → **Variables**, add:

```
MICHAEL_EMAIL         michael@lehr-law.com
CALENDLY_WEBHOOK_SIGNING_KEY   <required for Calendly — see below>
JOTFORM_WEBHOOK_SECRET <required for /webhooks/jotform; generate with `openssl rand -hex 32`>
JOTFORM_FORM_ID       (optional; defaults to 261987912769074)
DOWNSTREAM_URL        (leave blank for now, or paste a Power Automate URL)
LEAD_ACK_ENABLED      (leave unset until the acknowledgment copy is approved)
INTAKE_INVITE_ENABLED (leave unset until the questionnaire email copy is approved)
INTAKE_FORM_URL       (Jotform questionnaire link; required with INTAKE_INVITE_ENABLED)
INTAKE_SSN_FORM_URL   (optional; the encrypted Social Security number form, linked in the invite)
FEE_AGREEMENT_DRAFTS_ENABLED (true makes the Fee Agreement Draft stage draft from the templates; on since 2026-12-12)
FEE_AGREEMENT_TEMPLATE_SINGLE (template path in the site's Documents library; required with the flag)
FEE_AGREEMENT_TEMPLATE_JOINT  (template path for couples; required with the flag)
FEE_AGREEMENT_DRAFTS_FOLDER   (optional; defaults to "Fee Agreement Drafts")
FEE_AGREEMENT_PAGE_USER       (login for the /fee-agreement form; leave unset to keep it off)
FEE_AGREEMENT_PAGE_PASSWORD   (at least 16 characters; shorter keeps the form off)
CLIENT_FOLDERS_ENABLED (optional; true makes the client folder on Engaged (Accepted))
JOTFORM_INTAKE_WEBHOOK_SECRET (optional; enables POST /webhooks/jotform-intake and signs the lead_id field)
CLIO_GROW_INBOX_TOKEN <required for Clio Grow Lead Inbox delivery on /webhooks/jotform and /api/chat-lead>
CLIO_CLIENT_ID        (optional; Clio Manage payment sync — see "Clio Manage payment sync")
CLIO_CLIENT_SECRET    (optional; with CLIO_CLIENT_ID)
CLIO_REFRESH_TOKEN    (optional; minted once at /oauth/clio/start)
CHAT_ALLOWED_ORIGINS  https://www.lehr-law.com (comma-separated CORS allowlist)
CHAT_SHAREPOINT_SYNC  true (default; set to false to skip SharePoint sync for chat leads)
```

**Website Assistant (`POST /api/chat-lead`).** Set `CLIO_GROW_INBOX_TOKEN` to
your Clio Grow Lead Inbox token (kept server-side in Railway so it never ships
in browser JavaScript). `CHAT_ALLOWED_ORIGINS` accepts a comma-separated list
of allowed `Origin` headers and defaults to `https://www.lehr-law.com` (include
`http://localhost:5173` only in local dev); requests from any other or missing
origin receive `403`. `CHAT_SHAREPOINT_SYNC` defaults to enabled (`!== "false"`)
so email-bearing chat leads upsert into `Client Pipeline` under `Source:
"Website Message"` without overwriting `TallySubmissionID`; set
`CHAT_SHAREPOINT_SYNC=false` to disable SharePoint writes for chat leads while
keeping Michael's email and Clio Grow delivery active. If Clio Grow rejects or
times out while Michael's email succeeds, the server emails an `[ALERT] Clio
Grow sync failed` notice; only a double failure (both email and Clio Grow
failing, or email failing while `CLIO_GROW_INBOX_TOKEN` is unset) returns `502`.

**Lead acknowledgment email.** When `LEAD_ACK_ENABLED=true`, every valid
Tally contact-form submission also sends the lead an acknowledgment from
`MICHAEL_EMAIL` — "received, here's what happens next" with links to the
what-to-expect page. It carries no booking link: Michael reviews each
request and emails a scheduling link only if the matter is a good fit. This is Flow D step 5 of
`docs/client-pipeline.md`. It ships **disabled** because the template copy
in `lib/lead-ack.js` needs Michael's approval (decision **[D17]**) before
it goes in front of prospects — flip the variable on in Railway once he
signs off. Rejected payloads (unknown form, bad `form_source`) never get
an acknowledgment, and a failed acknowledgment send never blocks Michael's
own notification.

**Intake questionnaire invitation.** When both `INTAKE_INVITE_ENABLED=true`
and `INTAKE_FORM_URL` are set, moving a Client Pipeline item to `Engaged
(Accepted)`, after the client signs the fee agreement, emails them a link to the Jotform questionnaire, pre-filled with
their name, email, and phone (`lib/intake-invite.js`). Michael's stage change
is the approval step; the lead acknowledgment asks people to hold confidential
details until he has agreed to represent them. Michael still gets a notification
either way. With the flag off, or when the item has no email, that notification asks
him to send the questionnaire by hand. `Consult Held` emails only Michael. The pre-fill parameter names in
`PREFILL_PARAMS` must match the unique names set on the form's first-page
fields in Jotform. The link carries personal details, so it is only ever put
in the email to that client and is never logged. It ships **disabled** until
Michael approves the copy. When `INTAKE_SSN_FORM_URL` is also set, the
invite links the separate encrypted Social Security number form, pre-filled
the same way; without it, the email says Michael will send that form himself.

(The `GRAPH_*`/`SHAREPOINT_*` variables that power both the SharePoint sync
and email sending are set up in the "SharePoint Client Pipeline sync"
section below.)

Railway automatically sets `PORT`. Do not override it.

### 3. Get your public URL

The live service already has one:
`https://webhook-server-production-a5dd89ec.up.railway.app`. Use that as the
base for every webhook URL below.

Setting up a fresh service instead: go to **Settings → Networking**, click
**Generate Domain** for a URL like `https://<name>.up.railway.app`, then point
Calendly, Tally, Jotform and `GRAPH_NOTIFICATION_URL` at it. An older Railway
project served this code at `michael30-production.up.railway.app`; that host
404s now, so anything still aimed there is aimed at nothing.

Test it:

```bash
curl https://<your-railway-url>/
# → {"ok":true,"service":"lehr-law-webhook-server","ts":"..."}
```

---

## Configure Calendly webhooks

Calendly has no settings page for webhooks; subscriptions are managed through
its API. Since November 2026 that includes the Free plan. Use
`scripts/calendly-webhook.js`, run from your own machine:

1. In Calendly, open the **Profile menu → Developer → Personal access
   tokens** (on accounts not yet moved, it is on the Integrations page) and
   create a token with the `webhooks:read` and `webhooks:write` scopes.
   Calendly shows it once. Treat it like a password and delete it when you
   are done.
2. Generate a signing key and set it on the server first, so the first
   delivery is already verified:

   ```bash
   openssl rand -hex 32   # copy the output
   ```

   In Railway, set `CALENDLY_WEBHOOK_SIGNING_KEY` to it and redeploy. The
   server rejects every Calendly delivery until this value is configured.

3. From `webhook-server/`, with the same key in your shell:

   ```bash
   export CALENDLY_TOKEN=<token>
   export CALENDLY_WEBHOOK_SIGNING_KEY=<the key from step 2>

   node scripts/calendly-webhook.js list      # look for the old railway.app hook
   node scripts/calendly-webhook.js delete <uri of any stale subscription>
   node scripts/calendly-webhook.js create https://<your-railway-url>/webhooks/calendly
   ```

   `create` subscribes to `invitee.created` and `invitee.canceled`. It uses
   organization scope, which needs a Calendly owner or admin token; add
   `--scope=user` otherwise. If `CALENDLY_WEBHOOK_SIGNING_KEY` is not set, it
   generates a key and prints it once.

4. Book a test consultation on the live booking page. Railway's logs should
   show a `calendly` line with status 200, and Michael should get the "New
   consultation booked" email. Reschedule the test booking: Michael should
   get one "Rescheduled" email with the old and new times, and no
   "canceled" alert. Then cancel it to check `invitee.canceled` too.

Calendly's own new-booking email goes to whichever address owns the
Calendly account, independently of this server. Check in Calendly's
notification settings that it goes to Michael, so a server outage does not
silence booking alerts again.

---

## SharePoint Client Pipeline sync + email notifications

Every Tally message and Calendly booking/cancellation is upserted into a
SharePoint list called `Client Pipeline`, and email notifications to Michael
are sent, both via Microsoft Graph, using a single Azure AD app registration.
Email goes through Graph's `/sendMail` API rather than SMTP because this
tenant's Security Defaults policy blocks Basic Auth SMTP outright — Graph's
app-only OAuth2 flow isn't subject to that restriction.

### 1. Create the SharePoint site and list

1. In the Microsoft 365 admin center, create a new **private** SharePoint
   site named "Lehr Law Practice". Restrict membership to Michael (and any
   future admin); enforce MFA for all members; enable audit logging.
2. In that site, create a list named `Client Pipeline` with these columns
   (all single line of text unless noted):
   - `Title` (built in)
   - `LeadID`, `FirstName`, `LastName`, `Email`, `Phone`
   - `Source` (choice: Website Message / Booking)
   - `DesiredProductCode`, `DesiredProductLabel`
   - `TallySubmissionID`, `CalendlyEventURI`
   - `InquiryReceivedAt` (date and time)
   - `Stage` (single line of text — values used by the sync: `New Inquiry`,
     `Consult Scheduled`, `Consult Cancelled`)
   - `ConsultStart`, `ConsultEnd` (date and time), `ConsultTimeZone`
   - `Notes` (multiple lines of text)
3. **Index the `Email` and `CalendlyEventURI` columns** (List settings →
   Indexed columns) — Graph's `$filter` on these fields requires it for
   reliable results at scale.
4. Enable list **versioning** (List settings → Versioning settings) — this
   is the audit trail for this phase (no separate `Pipeline Activity` list
   yet).

### 2. Register the Azure AD app

1. In the Entra admin center → **App registrations** → **New registration**.
   Name it something identifiable, e.g. "Lehr Law Webhook Server".
2. Under **API permissions** → **Add a permission** → **Microsoft Graph** →
   **Application permissions** → search for and add both `Sites.Selected`
   and `Mail.Send`. An admin must grant consent for both.
3. `Mail.Send` allows the app to send mail as _any_ mailbox in the tenant
   by default — restrict it to `michael@lehr-law.com` only via an Exchange
   **application access policy** (Exchange Online PowerShell:
   `New-ApplicationAccessPolicy -AppId <client-id> -PolicyScopeGroupId
michael@lehr-law.com -AccessRight RestrictAccess -Description "Webhook
server — Michael's mailbox only"`). Without this, the app's blast radius
   if the client secret ever leaks extends to every mailbox in the tenant.
4. Under **Certificates & secrets** → **New client secret**. **Set an
   expiration of 12 months or less** — do not create a secret with no
   expiration. Record the secret value immediately; it's shown only once.
5. Record the **Application (client) ID** and **Directory (tenant) ID**
   from the app's Overview page.

### 3. Grant the app access to only the new site (Sites.Selected)

`Sites.Selected` grants zero site access by default — you must explicitly
grant this app permission to the one site it needs, using Graph Explorer or
a one-off authenticated request as a tenant admin:

```http
POST https://graph.microsoft.com/v1.0/sites/{site-id}/permissions
Content-Type: application/json

{
  "roles": ["write"],
  "grantedToIdentities": [{
    "application": {
      "id": "{app-client-id}",
      "displayName": "Lehr Law Webhook Server"
    }
  }]
}
```

Find `{site-id}` via `GET https://graph.microsoft.com/v1.0/sites/{tenant}.sharepoint.com:/sites/{site-name}`.
Find `{list-id}` via `GET https://graph.microsoft.com/v1.0/sites/{site-id}/lists`.

### 4. Set the Railway environment variables

In the Railway dashboard → your project → **Variables**, add the five
`GRAPH_*`/`SHAREPOINT_*` values from `.env.example` above, using the
tenant ID, client ID, client secret, site ID, and list ID from steps 2–3.

```
# Flow E — stage engine (Graph change notifications)

GRAPH_NOTIFICATION_URL=https://<your-railway-url>/webhooks/graph-pipeline
GRAPH_SUBSCRIPTION_CLIENT_STATE=<long random string — rotate like CALENDLY_WEBHOOK_SIGNING_KEY>
SHAREPOINT_ACTIVITY_LIST_ID=<list id of the Pipeline Activity list>
```

### 5. Rotation reminder

Set a calendar reminder for one month before the client secret's expiration
to generate a new one (Certificates & secrets → New client secret → update
`GRAPH_CLIENT_SECRET` in Railway → delete the old secret from the app
registration).

### Flow E deploy checklist

0. Backfill `PreviousStage = Stage` on ALL existing Client Pipeline items
   before setting the Flow E env vars below. The engine's first delta call
   is a full baseline of every list item; any historical item whose
   `Stage` doesn't already equal `PreviousStage` (e.g. one manually
   sitting in "Consult Held") would otherwise look like a fresh transition
   on day one — emailing Michael and writing ledger rows for matters
   handled long ago. Do a one-time bulk edit (SharePoint grid view, or a
   Graph `PATCH` per item) to set `PreviousStage` equal to the current
   `Stage` everywhere first.
1. Confirm the `Pipeline Activity` list's internal column names match
   `lib/pipeline-activity.js` `FIELDS` (`EventKey`, `EventType`,
   `EventSource`, `EventTimestamp`, `ActorOrFlow`, `Summary`, `Outcome`,
   `ErrorDetails`, plus the `PipelineItem` lookup written as
   `PipelineItemLookupId`):
   `GET https://graph.microsoft.com/v1.0/sites/{site-id}/lists/{activity-list-id}/columns`
   — fix `FIELDS` (one place) if any differ. Verified against the live
   list 2026-07-26; all columns matched, and the pipeline-item reference
   uses the list's `PipelineItem` lookup column.
   Also create an index on the `EventKey` column — the engine's
   idempotency lookup uses a non-indexed `$filter` that SharePoint may
   start rejecting once the list passes the ~5,000-item view threshold.
2. Set the three env vars above in Railway and redeploy.
3. Watch the boot log for `[subscriptions] {"action":"created",...}` —
   the validation handshake fails (and subscription creation errors) if
   the deployed URL isn't reachable over HTTPS. If the boot log shows
   `{"action":"created",...}` on EVERY restart instead of settling into
   `checked`/`ok`, Graph is echoing the subscription resource string in a
   different format than `sites/{site-id}/lists/{list-id}` and the
   resource filter in `lib/subscriptions.js` needs adjusting — otherwise
   duplicate subscriptions will accumulate.
4. Test end-to-end: move a test item's `Stage` to `Consult Held` in the
   SharePoint UI; expect exactly one reminder email, one success row in
   `Pipeline Activity`, and `PreviousStage`/`StageChangedAt` set on the
   item — and no repeat when the item is touched again.

---

## Fee agreement drafts

Moving a Client Pipeline item to `Fee Agreement Draft` asks for a draft of
the fee agreement (`lib/fee-agreement.js`, spec
`docs/superpowers/specs/2026-12-12-fee-agreement-drafts-design.md`). The
service:

1. reads the item's names, emails, product, `FeeQuoted`, optional
   `FeeFirstInstallment` and `FeeOperatingAccount`;
2. fills the Single or Joint template (Joint when `JointClientFirstName` and
   `JointClientLastName` are set) from the site's Documents library;
3. saves `<Last>, <First> - Fee Agreement DRAFT <date>.docx` and a PDF copy
   in `FEE_AGREEMENT_DRAFTS_FOLDER`;
4. emails Michael the links, any warnings, and a review checklist (B&P Code
   § 6148, Rule 1.15(b), Rule 1.4.2, e-signature consent, joint consent).

**Nothing is sent to the client.** Michael edits the draft if needed,
uploads the PDF to the client's Clio matter, sends it with Clio
e-signature, and sets the stage to `Fee Agreement Sent` himself.

If a required field is missing, Michael gets one "not drafted yet" email
listing what to fill in. The case retries on the item's next save, so he
does not need to move the stage again. A template tag the service does not
fill, or a broken tag, fails the case with an `[ALERT]` naming the problem,
rather than leaving a blank in the agreement. The tags are listed in
`docs/fee-agreement-template.md`. If Graph cannot make the PDF copy, the
email says so and the Word draft still arrives.

Once a draft has been made, moving the item out of `Fee Agreement Draft` and
back does not make a new one (the stage engine's event key is per stage).
Edit the Word draft instead.

Off until `FEE_AGREEMENT_DRAFTS_ENABLED=true` and both template paths are
set. Both are set in production since 2026-12-12, at David's request and
before Michael approved the template wording: the templates' first line
reads "DRAFT TEMPLATE — NOT YET APPROVED", and drafts go only to Michael.
A test item that day produced the Word draft and the PDF copy under the
service's `Sites.Selected` grant, and the review email was sent. With the flag off, the stage still emails Michael a reminder to draft
by hand. The stage choice and the `FeeQuoted`, `FeeFirstInstallment` and
`FeeOperatingAccount` columns are in `ops/sharepoint/site.json` and are
on the live list (a dry run on 2026-12-12 reported nothing to change).
`apply_site.py` only checks that a column with a given name exists, so it
does not catch a wrong type or display name. On 2026-12-12 `FeeQuoted` was
showing the display name `FeeQuoted`, and it was renamed to `Fee quoted` by hand.

### The fee agreement form (`/fee-agreement`)

The same draft without SharePoint: Michael opens
`https://<railway domain>/fee-agreement`, signs in, types the client's
names, emails, service, flat fee, optional first installment and the
operating-account choice, and the filled Word draft downloads to his
browser (`lib/fee-agreement-page.js`). It uses the same templates, checks
and file name as the stage. Blocking problems are shown on the form; warnings
are shown once and the next click downloads anyway.

Nothing is saved, emailed or sent to the client. The only Graph call is
reading the template. Michael reviews the draft, saves it to the client's
folder if he wants a copy there, and sends it from Clio as usual.

Protection:

- HTTP Basic Auth with `FEE_AGREEMENT_PAGE_USER` and
  `FEE_AGREEMENT_PAGE_PASSWORD`, compared in constant time. Keep the login
  in 1Password. Rotating it is a Railway variable change and a redeploy.
- Off unless both are set, the password is at least 16 characters, and both
  template paths are set. It does not need `FEE_AGREEMENT_DRAFTS_ENABLED`.
- 30 requests per 15 minutes per address, so a password cannot be guessed
  quickly.
- A request that came in over plain http is refused before the login is
  asked for. A form posted from another site is refused.
- `Cache-Control: no-store`, `noindex`, `no-referrer`, like the approval
  pages. Logs record only whether the draft was joint, never names.

## Client folders (Engaged (Accepted))

Moving a Client Pipeline item to `Engaged (Accepted)` makes the matter's
folder in the Lehr Law Practice site's `Clients` library
(`lib/client-folders.js`, `docs/client-pipeline.md` §4.5):

1. The name is `MatterID - LastName`, or just `MatterID` when it already
   contains the last name (Clio's `00012-Smith`). No full names.
2. The folder is made, then each numbered subfolder of `_Template`
   (`01 Intake` ... `06 Correspondence`) is made inside it by name. Nothing
   is copied, which sidesteps §4.5's warning about nested copies. Files in
   `_Template` and product folders under it are not carried over.
3. Its link goes into `ClientFolderURL`, and Michael is emailed it.

A folder that already exists is reused, so a retry after a partial failure
finishes the job. An item that already has `ClientFolderURL` gets no new
folder. With `MatterID` empty, Michael gets one email asking for it and the
case retries on the item's next save (the Clio sync fills `MatterID` when the
matter is created in Clio). The same stage also sends the client the
questionnaire (see above), before the folder step. The §6 engagement gate is **not** checked: its conditions wait on [D7] and [D8].

Off until `CLIENT_FOLDERS_ENABLED=true`; with it off the stage emails Michael
a reminder to make the folder by hand. Before turning it on, add the
`ClientFolderURL` column: it is in `ops/sharepoint/site.json`, applied with
`ops/sharepoint/apply_site.py --apply`. Writing to a column that does not
exist fails the case. The service's `Sites.Selected` grant covers the
`Clients` library; no new permission is needed.

## Tally webhooks (retired)

Both Tally forms are decommissioned and `/webhooks/tally` answers `410 Gone`.

**By hand, in Tally:** the webhook on form `4ax92A` was left in place and
enabled, pointing at `/webhooks/tally` on the live host. Delete or disable it
there, or Tally keeps delivering to a route that now rejects every call and
its delivery log fills with failures. Nothing is lost either way — a
submission to that form reaches neither Michael nor Clio Grow.

## Configure the Jotform webhook

The consultation request form (`261987912769074`) posts to
`/webhooks/jotform`.

1. Generate a secret with `openssl rand -hex 32` and set it in Railway as
   `JOTFORM_WEBHOOK_SECRET`. Never commit it.
2. In Jotform, open the form → **Settings → Integrations → Webhooks** and add:
   ```
   https://<railway-host>/webhooks/jotform?token=<JOTFORM_WEBHOOK_SECRET>
   ```
3. Submit a test entry. You should get a `200` with `{"ok":true,...}`, an email
   to Michael, and a lead in the Clio Grow Lead Inbox.

The token lives in the URL, so treat the full URL as a secret: paste it into
Jotform's settings only, never into chat, docs, or screenshots. To rotate,
change the Railway variable and the Jotform webhook URL together.

## Configure the questionnaire webhook

`POST /webhooks/jotform-intake` marks a Client Pipeline row as having received
its intake questionnaire. The answers stay in Jotform: nothing files them
into the matter folder yet.

The route is not registered unless `JOTFORM_INTAKE_WEBHOOK_SECRET` is set and
`INTAKE_FORM_URL` yields a form id, so an unconfigured deploy exposes nothing.

1. Generate a secret with `openssl rand -hex 32` and set it in Railway as
   `JOTFORM_INTAKE_WEBHOOK_SECRET`. Never commit it. The same value derives the
   key that signs the hidden `lead_id` field, so there is no second secret.
2. On the questionnaire form, add a **hidden field with the unique name
   `lead_id`**. Without it no submission can be matched to a row, because an
   email address on its own is not accepted as authority to write (see below),
   so each one is emailed to Michael for manual entry. Set the secret no later
   than `INTAKE_INVITE_ENABLED`: an invite sent before the secret exists
   carries no `lead_id`.
3. In Jotform, open that form, then **Settings -> Integrations -> Webhooks**:

   ```
   https://<railway-host>/webhooks/jotform-intake?token=<JOTFORM_INTAKE_WEBHOOK_SECRET>
   ```

4. **Add the `IntakeReceived` (Yes/No) and `IntakeReceivedAt` (Date and time)
   columns to the Client Pipeline list.** `docs/client-pipeline.md` §4.1 lists
   them, but they have never been created, and without them every write fails
   with a 400. Michael is emailed when that happens rather than the submission
   being lost, but nothing is recorded until the columns exist.

The token lives in the URL, so treat the full URL as a secret: paste it into
Jotform's settings only, never into chat, docs, or screenshots. To rotate,
change the Railway variable and the Jotform webhook URL together. Rotating it
also invalidates every `lead_id` already sent out, so questionnaires already in
flight become manual entries.

`lead_id` is signed rather than a bare item id, because the value passes
through the client's browser and SharePoint item ids are sequential: an
editable one would let a client mark another client's intake as received. The
signing key is derived from this secret and is deliberately not shared with
`APPROVAL_SIGNING_SECRET`, since `/approve` signs the same message shape and
emails a booking link.

**A valid token is the only thing that can identify a row.** There is no lookup
by email address, although `docs/client-pipeline.md` §5 describes one. Matching
on an address alone would mean anybody who knows a client's email could submit
the public questionnaire and mark that client's intake received, which stops
Flow G's nudges and shows Michael a false "intake done". That is the same harm
signing the field prevents. The submitted email must also match the one the row
holds, and a missing address on either side is refused. That check is not
protection against a forwarded link, since the prefilled address travels in the
same URL as the token; it catches a submission that does not belong to the row
the token names.

## One-click approval and booking links

Michael's new-lead email carries an **Approve** button. It opens
`/approve/:itemId` (a confirmation page; mail scanners open links, so GET
never sends anything), and confirming there emails the client a single-use
Calendly link. The link carries a signed tag for the pipeline row in
`utm_content` (signed with `APPROVAL_SIGNING_SECRET`, its own action, valid a
year), so the booking lands on that row even if the client books under
another email. With `AUTO_APPROVE_ENABLED=true`, a Jotform request whose only
service is the Complete Living Trust Package gets that link automatically,
inside the acknowledgment email. Unset (the default), it waits for **Approve**
like every other request, which keeps the preliminary conflict review
(`docs/client-pipeline.md` §6) ahead of the consultation.
Either way the pipeline item gets `BookingLinkSentAt` / `BookingLinkSentBy`
and moves from `New Inquiry` to `Booking Link Sent`. A link is only sent for an
item still at `New Inquiry`, and only once per item; a second link has to be
sent by hand. Auto-send also needs `LEAD_ACK_ENABLED=true`, because the link
travels inside the acknowledgment; with it off, those requests get the Approve
button instead. Design:
`docs/superpowers/specs/2026-12-07-one-click-approval-design.md`.

The feature is off until all four Railway variables are set:

| Variable                  | Value                                                                                  |
| ------------------------- | -------------------------------------------------------------------------------------- |
| `CALENDLY_API_TOKEN`      | Calendly personal access token (Integrations → API & Webhooks)                         |
| `CALENDLY_EVENT_TYPE_URI` | The consultation event type, `https://api.calendly.com/event_types/<uuid>`             |
| `APPROVAL_SIGNING_SECRET` | `openssl rand -hex 32`; rotating it invalidates every Approve link already sent        |
| `PUBLIC_BASE_URL`         | This service's public origin, e.g. `https://<railway-host>`, used in the Approve links |
| `AUTO_APPROVE_ENABLED`    | Optional. `true` auto-sends the link for trust-package-only requests; unset waits      |

`PUBLIC_BASE_URL` has to be the bare origin — no path, query or trailing
segment — because `buildActionUrl` appends `/approve/<id>` to it. Nothing in
the request path reads it, so a wrong value used to be invisible: the link was
built, the email sent, and the click landed on whatever answered at that host.
A host missing one hyphen once sent every Approve link to Railway's edge, which
replied `{"status":"error","code":404,"message":"Application not found"}` while
this service logged nothing and still reported `approvals=true`, because
`APPROVALS_CONFIGURED` only tests that the variable is non-empty.

At boot the service now checks the value itself (`lib/public-base-url.js`) and
logs under `scope: "public-base-url"` — one `info` line naming the origin when
the host confirms it is this service, or an `error` naming the reason when it
does not. The check retries a few times, because Railway's edge can take a
moment to route to a freshly booted container. It never throws and never
disables approvals: Railway probes `/` continuously, so exiting on a bad link
would turn a misconfiguration into an outage. **If that `error` line is in the
deploy log, every Approve and Decline link being emailed is dead** — fix the
variable, which redeploys the service, then confirm the `info` line appears.

`INTAKE_FORM_URL` and `CALENDLY_EVENT_TYPE_URI` had the same weakness and get
the same treatment at boot, in `lib/env-urls.js`, logged under
`scope: "env-urls"`. These are shape checks only: neither host can be asked
whether it is ours, so the service cannot confirm the value is _right_, only
that it is not obviously broken.

- `INTAKE_FORM_URL` is checked whenever it is set, not only when
  `INTAKE_INVITE_ENABLED` is on, because `POST /webhooks/jotform-intake` takes
  its expected form id from the same variable and is live while the invite is
  off. An `error` means `formIdFromUrl` yields no id, so the receipt route
  rejects every submission and any invite carries a dead questionnaire link. A
  host outside `form.jotform.com` / `submit.jotform.com` only **warns**:
  Jotform serves other domains, so being off that list is worth a look rather
  than an alarm.
- `CALENDLY_EVENT_TYPE_URI` must be an `api.calendly.com/event_types/<id>` URL.
  The mistake this catches is pasting the public scheduling link
  (`https://calendly.com/<user>/<slug>`), which is a perfectly valid URL and
  would otherwise surface as a `502 Not sent` page in front of Michael. The id
  itself is not pattern-matched — Calendly's ids are opaque, and a stricter
  rule risked rejecting the real value.

Neither check disables anything, for the same reason as above: a guard that
quietly switches off a working invite is the same silent failure in reverse.

Before turning it on, add the `Booking Link Sent` stage and the
`BookingLinkSentAt` (date/time) and `BookingLinkSentBy` (choice: Michael, Auto)
columns to the Client Pipeline list, and get Michael's sign-off on the two client
emails (`lib/lead-ack.js` with a booking link, `lib/booking-invite.js`). The
startup log's `approvals` flag shows whether the feature is on.

---

## One-click decline

New-lead emails and the morning digest include a secondary **Decline / Not a fit**
link beside **Approve** when `DECLINE_ENABLED=true`, `APPROVAL_SIGNING_SECRET`,
and `PUBLIC_BASE_URL` are set. It uses domain-separated HMAC tokens
(`decline:<itemId>.<exp>`) so Approve and Decline links cannot be replayed
across routes.

- `GET /decline/:itemId` shows the client's name and service with reason radio
  buttons (`Outside practice area`, `Not a fit`, `At capacity`, `Conflict of interest`,
  `Close silently`) and an optional Bar Association of San Francisco LRIS
  referral checkbox. Nothing is sent or written on `GET`.
- `POST /decline/:itemId` runs under the shared per-item lock (`lib/pipeline-item-lock.js`),
  sets `Stage` (`Not a Fit` or `Declined`), `PreviousStage`, `ClosedReason`, and
  `StageChangedAt` in SharePoint, and writes a `lead:declined` row in
  `Pipeline Activity` (when `SHAREPOINT_ACTIVITY_LIST_ID` is set).
- Client-facing decline emails (`lib/decline-email.js`) are sent only when
  `DECLINE_EMAIL_ENABLED=true`. Michael approved the copy on 2026-12-18 **[D17]**,
  and both variables were set in production that day.
- A request can be declined until a consultation is booked: at `New Inquiry`,
  or at `Booking Link Sent`, so a conflict found after approval (or after the
  trust-package auto-approval, whose new-lead email keeps its Decline link) can
  still be closed. Calendly cannot withdraw a `/scheduling_links` link, which
  stays bookable for up to 90 days, so the confirm and result pages say so and
  the decline email asks the client to disregard it. If the client books with
  it anyway, the booking is left off the closed row and Michael gets a
  `[DECLINED CLIENT BOOKED]` alert with the Calendly cancel link. Once a
  consultation is booked, the link answers 409: cancel in Calendly first.

---

## Weekday morning digest (Flow F)

When `DAILY_DIGEST_ENABLED=true` and `SHAREPOINT_ACTIVITY_LIST_ID` are set,
`lib/daily-digest.js` checks every 5 minutes and sends one digest email to
`MICHAEL_EMAIL` on weekday mornings (`DAILY_DIGEST_TIME`, default `07:30`
`America/Los_Angeles`, with a noon cutoff). It records `digest:YYYY-MM-DD` in
`Pipeline Activity` so Railway restarts never send a duplicate digest.

Test against live SharePoint lists from `webhook-server/`:

```bash
node scripts/send-digest.js --dry-run          # prints counts + text body
node scripts/send-digest.js --send             # emails MICHAEL_EMAIL once
node scripts/send-digest.js --send --record    # also records digest:YYYY-MM-DD
```

Set `DAILY_DIGEST_SEND_WHEN_EMPTY=false` to skip sending the "All clear" heartbeat
on quiet mornings. Before turning it on, confirm `Stage` is indexed on
`Client Pipeline`, `PipelineItem` lookup is optional on `Pipeline Activity`, and
`EventKey`/`EventTimestamp` are indexed on `Pipeline Activity`. Design:
`docs/superpowers/specs/2026-12-07-daily-digest-and-decline-design.md`.

## Client reminders (Flow G)

Off until `CLIENT_NUDGES_ENABLED=true`, because the copy is DRAFT pending
Michael's approval **[D17]** (`docs/michael-email-copy-review.md` §4). It also
needs `SHAREPOINT_ACTIVITY_LIST_ID`. `lib/client-nudges.js` checks every 15
minutes and runs once per weekday from `CLIENT_NUDGES_TIME` (default `10:00`,
in `DAILY_DIGEST_TIMEZONE`) until 17:00:

| Stall                                                                | Reminders at        | Link in it                                        | Needs                                           |
| -------------------------------------------------------------------- | ------------------- | ------------------------------------------------- | ----------------------------------------------- |
| `Booking Link Sent`, nothing booked                                  | 3, 6 business days  | a new single-use Calendly link, tagged to the row | `CALENDLY_API_TOKEN`, `CALENDLY_EVENT_TYPE_URI` |
| `Engaged (Accepted)`, `OnboardingSent` Yes, `IntakeReceived` not Yes | 5, 10 business days | the prefilled questionnaire link                  | `INTAKE_FORM_URL`                               |

At most two of each per row, never two within the first interval, counted
from `BookingLinkSentAt` / `OnboardingSentAt`. The send-once record is a
`Pipeline Activity` Success row with EventKey `nudge:<booking|intake>:<itemId>:<n>`,
so no Client Pipeline columns are needed (`IntakeNudgeCount` and the like in
the spec are unused). A row stops matching when it books, the questionnaire
arrives, the stage moves, or it closes. `[NO NUDGE]` in a row's Notes stops
both kinds by hand. If a reminder is sent but its ledger write fails, Michael
gets an `[ALERT]` naming the EventKey to add. Nothing moves a row to
`No Response` yet; the digest's "Needs follow-up" list is where that is decided.

## Clio Manage payment sync

Records Clio payments on the Client Pipeline (`docs/client-pipeline.md` §9).
It reads Clio and never writes to it, and it never changes `Stage`.

- **Matter created** in Clio: the server reads the matter's client and links
  the one open pipeline item with that email by writing `ClioMatterID`, and
  `MatterID` (Clio's matter number, such as `00012-Smith`) if the item has
  none. A `MatterID` set by hand is never replaced. No
  match, several matches, a client without an email, or an item already
  linked to another matter: Michael gets a `[Clio]` email and nothing is
  written.
- **Bill issued** on a linked matter (state `awaiting_payment`): the first
  slot not yet `Paid` (`DepositStatus`, then `FinalPaymentStatus`) becomes
  `Requested`. No email, since Michael sent the bill himself. A slot already
  `Requested` or `Paid` is left alone, and a bill on an unlinked matter is
  skipped quietly (its paid event emails him). Clio's bill webhook fires on
  state changes, so a bill that goes from draft to issued is seen; one
  created straight into `awaiting_payment` is not, until it is paid.
- **Bill paid** on a linked matter: the first paid bill sets `DepositStatus`
  to `Paid` (with `DepositPaidAt` and `DepositClioBillID`), the next sets
  `FinalPaymentStatus`, and `PaymentStatusConfirmedBy` becomes
  `Clio (automatic)`. Michael is emailed each time so he can correct the
  deposit/final call. A bill already recorded is skipped, so a repeated Clio
  event changes nothing.
- **Payment reversed**: when a bill the sync recorded is no longer paid
  (payment deleted, bill voided or deleted), its status goes back to
  `Requested` (bill still awaiting payment) or `Not requested` (void or
  gone), its date and bill ID are cleared, and Michael is emailed. Clio sends
  no webhook when a payment is deleted (seen in the 2026-12-12 live test), so
  the 12-hour timer also re-checks every bill recorded on an item whose
  `PaymentStatusConfirmedBy` is `Clio (automatic)` (log line `reconciled`).
  A bill paid again later is recorded again.

It watches bills rather than Clio Payments records because
`/clio_payments/payments` returns only payments made through links the app
itself created, which would miss every request Michael sends from Clio.

**Webhooks** (`lib/clio-webhooks.js`). On boot and every 12 hours (before the
reversal re-check) the server
lists its webhooks, keeps an enabled one whose secret it knows, renews it
within 48 hours of its 30-day expiry, and replaces anything else. A new
webhook's handshake secret is never trusted as sent: it is used only once
Clio accepts it through the authenticated `PUT /webhooks/{id}/activate` (or it
matches the `shared_secret` the API returned). Every delivery must then carry
a valid `X-Hook-Signature` (HMAC-SHA256 of the raw body) or gets `401`. With
the feature off, the route answers `410`, which makes Clio drop the webhook.

**Setup** (Clio's US region only, `app.clio.com`):

1. In Clio's developer portal (developers.clio.com), signed in as Michael,
   create an app with redirect URI
   `<PUBLIC_BASE_URL>/oauth/clio/callback`, read-only Matters, Contacts and
   Billing permissions, and read/write Webhooks permissions.
2. Set `CLIO_CLIENT_ID` and `CLIO_CLIENT_SECRET` in Railway. With
   `PUBLIC_BASE_URL` already set and no `CLIO_REFRESH_TOKEN`, the server
   starts in setup mode (`clioSetup: true` in the `listening` log).
3. Michael opens `<PUBLIC_BASE_URL>/oauth/clio/start`, signs in to Clio and
   clicks Allow. The page that follows shows the refresh token once; paste
   it into Railway as `CLIO_REFRESH_TOKEN`. Manage refresh tokens do not
   expire; revoking the app in Clio cancels it.
4. After the redeploy the log shows `clio: true`, then a `clio-webhooks`
   `ensured` line with `matter` and `bill` both `created`.
5. The payment columns are already on the live list (`apply_site.py` dry
   run, 2026-12-12: nothing to change). Test with a $1 bill on a test matter.

---

## Optional: forward to Power Automate or Relay.app

Set `DOWNSTREAM_URL` to any HTTP endpoint that accepts POST with
`Content-Type: application/json`. The server sends a clean, flat JSON object:

**Tally payload:**

```json
{
  "source": "tally",
  "submissionId": "abc123",
  "formId": "4ax92A",
  "contractVersion": "2",
  "firstName": "Jane",
  "lastName": "Smith",
  "email": "jane@example.com",
  "phone": "415-555-0100",
  "service": "Complete Living Trust Package",
  "message": "...",
  "page": "contact",
  "receivedAt": "2026-07-18T04:00:00.000Z"
}
```

**Calendly booking payload** (`eventType` is `booking.rescheduled` when the
booking replaces one the client rescheduled; the old half of a reschedule
forwards nothing):

```json
{
  "source": "calendly",
  "eventType": "booking.created",
  "name": "Jane Smith",
  "email": "jane@example.com",
  "eventName": "Estate Planning Consultation",
  "startTime": "2026-07-25T14:00:00.000Z",
  "endTime": "2026-07-25T14:30:00.000Z",
  "questionsAndAnswers": [],
  "cancelUrl": "https://calendly.com/cancellations/...",
  "rescheduleUrl": "https://calendly.com/reschedulings/...",
  "receivedAt": "2026-07-18T04:00:00.000Z"
}
```

**Calendly cancellation payload:**

```json
{
  "source": "calendly",
  "eventType": "booking.canceled",
  "name": "Jane Smith",
  "email": "jane@example.com",
  "eventName": "Estate Planning Consultation",
  "startTime": "2026-07-25T14:00:00.000Z",
  "cancellationReason": "scheduling conflict",
  "receivedAt": "2026-07-18T04:00:00.000Z"
}
```

For **Relay.app**: create an HTTP trigger workflow, paste the trigger URL as
`DOWNSTREAM_URL`, then map the fields to your SharePoint pipeline actions.

For **Power Automate HTTP trigger**: requires Premium connector license. Set
the trigger URL as `DOWNSTREAM_URL`.

---

## Local development

Local values come from the `dev` config of the Doppler project
`lehr-law-webhook-server`. With the
[Doppler CLI](https://docs.doppler.com/docs/install-cli) installed and access
to that project:

```bash
# once per checkout or worktree, from the repo root (reads doppler.yaml)
doppler login
doppler setup --no-interactive

cd webhook-server
npm install
doppler run -- npm run dev    # node --watch server.js
```

`dev` holds generated secrets and no Microsoft Graph, Clio or Calendly API
credentials, and the features that email clients are off. Keep it that way:
the server acts on whatever it is given, so production values would email real
clients and write to the live Client Pipeline. Production values are set in
Railway, not Doppler.

Without Doppler, use a `.env` file. The server does not load one itself, so
`npm run dev` alone ignores it; pass it to Node:

```bash
cp .env.example .env    # fill in test values, not production ones
node --env-file=.env --watch server.js
```

Test with curl:

```bash
# health check — must stay unauthenticated and unlimited; Railway probes it
curl http://localhost:3000/

# the retired Tally route
curl -i -X POST http://localhost:3000/webhooks/tally
# -> HTTP/1.1 410 Gone
#    {"error":"Tally webhook retired"}
```

`/webhooks/jotform` and `/webhooks/jotform-intake` take
`multipart/form-data` with the shared secret in the `token` query parameter,
which is awkward to hand-roll; `server.test.js` covers both end to end.
