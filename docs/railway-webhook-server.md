# webhook-server on Railway: snapshot

Captured 2026-12-07 with the Railway CLI and API. Records how
`webhook-server/` is hosted, so it can be redeployed or moved elsewhere.
Secret values are not stored here, only variable names.

## Status

- **Serving.** `GET https://webhook-server-production-a5dd89ec.up.railway.app/`
  returns `{"ok":true,"service":"lehr-law-webhook-server",...}`.
- The service deploys from `main` on every push, so a merge that touches
  `webhook-server/` is a production deploy. The latest deployment succeeded
  2026-12-07 21:15 UTC.
- An earlier Railway project named `michael 3.0` served this code at
  `michael30-production.up.railway.app`. That project is gone and the host
  404s. Anything still pointing at it is pointing at nothing.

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

| Group           | Variables                                                                                                                |
| --------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Calendly        | `CALENDLY_WEBHOOK_SIGNING_KEY`                                                                                           |
| Jotform         | `JOTFORM_WEBHOOK_SECRET`                                                                                                 |
| Microsoft Graph | `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET`, `GRAPH_NOTIFICATION_URL`, `GRAPH_SUBSCRIPTION_CLIENT_STATE` |
| SharePoint      | `SHAREPOINT_SITE_ID`, `SHAREPOINT_LIST_ID`, `SHAREPOINT_ACTIVITY_LIST_ID`                                                |
| Clio Grow       | `CLIO_GROW_INBOX_TOKEN`                                                                                                  |
| Other           | `MICHAEL_EMAIL`                                                                                                          |

There are no `SMTP_*` variables: `lib/mailer.js` sends through Microsoft
Graph's `sendMail` with the same client credentials as the SharePoint sync,
which replaced SMTP AUTH. Railway injects `PORT` and its own `RAILWAY_*`
variables; another host will not need them.

**Unset, and so switched off:** `LEAD_ACK_ENABLED`,
`INTAKE_INVITE_ENABLED`, `INTAKE_FORM_URL` and
`JOTFORM_INTAKE_WEBHOOK_SECRET`. Each one gates a feature that is deployed
but dormant, so the lead acknowledgment, the questionnaire invite and the
questionnaire receipt webhook all do nothing until it is set.

`GRAPH_NOTIFICATION_URL` points at the Railway domain. If the service moves,
update it and recreate the Graph subscription, or SharePoint change
notifications keep going to the dead URL. This snapshot does not record its
current value, so check it against the domain above before assuming the
subscription is healthy.
