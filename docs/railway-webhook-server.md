# webhook-server on Railway: snapshot

Captured 2026-12-09 with the Railway CLI and API. Records how
`webhook-server/` is hosted, so it can be redeployed or moved elsewhere.
Secret values are not stored here, only variable names.

## Status

- **Serving.** `GET https://webhook-server-production-a5dd89ec.up.railway.app/`
  returns `{"ok":true,"service":"lehr-law-webhook-server",...}`.
- The service deploys from `main`, but only for pushes that touch
  `webhook-server/`: its watch paths are `["/webhook-server/**"]` (set on the
  service through the Railway API, recorded on #219 on 2026-12-12), so a
  site-only merge does not redeploy it. A merge that touches
  `webhook-server/` is a production deploy. The latest deployment recorded
  here succeeded 2026-12-09 05:05 UTC.
- An earlier Railway project named `michael 3.0` served this code at
  `michael30-production.up.railway.app`. It kept running, and redeploying
  from `main`, until 2026-12-31, when it was disconnected from GitHub and its
  deployment was removed. The host now 404s, so anything still pointing at it
  is pointing at nothing. The stopped project still exists and can be deleted
  once nothing turns out to need it.

## Project layout

- Railway project `lehr-law-webhook-server` (created 2026-12-03) in the
  personal workspace, one environment (`production`), one service
  (`webhook-server`).
- Source: GitHub `ohdaveed/michael3.0`, branch `main`, root directory
  `/webhook-server`. The service cannot read anything above that directory,
  which is why `product-contract.json` is duplicated into it.
- Public domain: `webhook-server-production-a5dd89ec.up.railway.app`. No
  custom domain.
- Builder Railpack; start command `npm start`; health check path `/`; one
  replica in `iad`. The repo has no `railway.json` or `nixpacks.toml`, so
  these live only on the service and have to be set again on any redeploy.

## Environment variables

Names as set on the service. See `webhook-server/README.md` for what each one
does.

| Group           | Variables                                                                                                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Calendly        | `CALENDLY_WEBHOOK_SIGNING_KEY`, `CALENDLY_API_TOKEN`, `CALENDLY_EVENT_TYPE_URI`                                                                                                |
| Jotform         | `JOTFORM_WEBHOOK_SECRET`, `JOTFORM_INTAKE_WEBHOOK_SECRET`, `INTAKE_FORM_URL`, `INTAKE_SSN_FORM_URL`, `INTAKE_INVITE_ENABLED`                                                   |
| Microsoft Graph | `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET`, `GRAPH_NOTIFICATION_URL`, `GRAPH_SUBSCRIPTION_CLIENT_STATE`                                                       |
| SharePoint      | `SHAREPOINT_SITE_ID`, `SHAREPOINT_LIST_ID`, `SHAREPOINT_ACTIVITY_LIST_ID`                                                                                                      |
| Clio Grow       | `CLIO_GROW_INBOX_TOKEN`                                                                                                                                                        |
| Clio Manage     | `CLIO_CLIENT_ID`, `CLIO_CLIENT_SECRET`, `CLIO_REFRESH_TOKEN` (set; live since 2026-12-12)                                                                                      |
| Approvals       | `APPROVAL_SIGNING_SECRET`, `PUBLIC_BASE_URL`                                                                                                                                   |
| Fee agreements  | `FEE_AGREEMENT_PAGE_USER`, `FEE_AGREEMENT_PAGE_PASSWORD`, `FEE_AGREEMENT_TEMPLATE_SINGLE`, `FEE_AGREEMENT_TEMPLATE_JOINT`, `FEE_AGREEMENT_DRAFTS_ENABLED` (all set 2026-12-12) |
| Other           | `MICHAEL_EMAIL`, `LEAD_ACK_ENABLED`                                                                                                                                            |

There are no `SMTP_*` variables: `lib/mailer.js` sends through Microsoft
Graph's `sendMail` with the same client credentials as the SharePoint sync,
which replaced SMTP AUTH. Railway injects `PORT` and its own `RAILWAY_*`
variables; another host will not need them.

**Set, and so switched on:** `LEAD_ACK_ENABLED` (added 2026-12-09), which
sends the lead acknowledgment; `INTAKE_FORM_URL` plus
`JOTFORM_INTAKE_WEBHOOK_SECRET`, which register the questionnaire receipt
webhook; and `DAILY_DIGEST_ENABLED` (turned on 2026-12-09, audit #242), the
weekday morning digest to `MICHAEL_EMAIL` that flags requests still waiting on
him. The four approval variables
(`CALENDLY_API_TOKEN`, `CALENDLY_EVENT_TYPE_URI`, `APPROVAL_SIGNING_SECRET`,
`PUBLIC_BASE_URL`) are all set, so one-click approval is live too.

A request whose only service is the trust package gets its Calendly link
automatically, with no review step, only when `AUTO_APPROVE_ENABLED=true` is
also set (`AUTO_APPROVE_LABEL` in `server.js`). It is unset, and stays unset:
on 2026-12-19 Michael decided to keep approving every request by hand, so his
review, including the preliminary conflict check in `docs/client-pipeline.md`
§6, always comes before a booking link (audit #242, D7).

`INTAKE_INVITE_ENABLED` is `true`. It was paused on 2026-12-09 (audit #242)
while the questionnaire lacked its show/hide conditions, but on 2026-12-18 it
was found already `true`: setting `true` triggered no redeploy, and setting
`false` did. The questionnaire it links to (`263411472337050`) has had its 24
conditions live since 2026-12-09, so the reason for the pause is gone. It was
toggled to `false` and back to `true` that day to force a fresh deploy
(`cb6ea28a`, 00:21 UTC on 2026-12-19), which runs with invites on.

`DECLINE_ENABLED` and `DECLINE_EMAIL_ENABLED` (one-click decline and the
client decline email) were set to `true` on 2026-12-18, after Michael approved
the decline templates; the deploy's startup log shows `declines: true` and
`declineEmail: true`.

**Unset, and so switched off:** `CLIENT_FOLDERS_ENABLED` (added 2026-12-12; needs the `ClientFolderURL` column first), `AUTO_APPROVE_ENABLED` (above)
and `DOWNSTREAM_URL` (forwarding a copy of each lead). Each
gates a feature that is deployed but dormant. Note that
`CHAT_SHAREPOINT_SYNC` is the exception to the pattern: it reads
`!== "false"`, so leaving it unset turns the chat-lead sync **on**.

`sendQuestionnaire` checks only that the client address contains `@`, not that
it can receive mail, so a row with a placeholder address still sends the
invite and the bounce lands in the `MICHAEL_EMAIL` mailbox. Verified live on
2026-12-09, when the invite still went out at `Consult Held`: two items each logged
`delta processed acted: 1` and emailed their client, and the one addressed at
`example.com` bounced.

`TALLY_FORM_ID` was deleted from the service on 2026-12-09. It was a leftover
from the retired Tally route (which now answers `410 Gone`) and was read by
nothing under `webhook-server/`; the only remaining mentions are in
`docs/superpowers/plans/`, which are dated records. Don't re-add it.

The boot log line (`scope: "server"`, message `listening`) prints most of
these flags as resolved, which is the quickest way to confirm what a running
instance actually has. As of deployment `ca14c35c` (2026-12-18 23:55 UTC) it
reads: `leadAck: true`, `approvals: true`, `clioGrow: true`, `jotform: true`,
`intakeWebhook: true`, `ssnForm: true`, `chatSharepointSync: true`,
`declines: true`, `declineEmail: true`, `dailyDigest: true`,
`clientNudges: false`, `clientFolders: false`, `downstream: false`.

**`INTAKE_INVITE_ENABLED` is not among them**, so the boot log cannot confirm
it. The flag only reaches `reportEnvUrls`, where it raises the severity of the
`INTAKE_FORM_URL` check when that URL is bad; while the URL is valid the line
reads `reason: valid` either way. Check the service config for this one, or
move an item to `Engaged (Accepted)` and look for `acted: 1`.

`GRAPH_NOTIFICATION_URL` points at the Railway domain. If the service moves,
update it and recreate the Graph subscription, or SharePoint change
notifications keep going to the dead URL. This snapshot does not record its
current value, so check it against the domain above before assuming the
subscription is healthy.
