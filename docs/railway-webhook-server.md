# webhook-server on Railway: snapshot

Captured 2026-12-02 with the Railway CLI. Records how `webhook-server/` was
hosted, so it can be redeployed or moved elsewhere. Secret values are not
stored here, only variable names.

## Status

- **Not serving.** The last three deployments are all `REMOVED`; the newest is
  from 2026-08-10 (commit `12167f7`).
- `GET https://michael30-production.up.railway.app/` returns 404.
- While it is down, Tally leads, Calendly bookings and SharePoint pipeline
  updates are not processed by this service.

## Project layout

- Railway project `michael 3.0`, one environment (`production`), one service
  (`michael3.0`).
- Source: this GitHub repo.
- Public domain: `michael30-production.up.railway.app`. No custom domain.
- Service settings: no root directory, start command, build command or health
  check path is set on the service, and the repo has no `railway.json` or
  `nixpacks.toml`. `CLAUDE.md` expects the root directory to be
  `webhook-server/`, and the health check to be `/`. Set both on any redeploy.

## Environment variables

Names as set on the service. See `webhook-server/README.md` for what each one
does.

| Group           | Variables                                                                                                                |
| --------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Calendly        | `CALENDLY_WEBHOOK_SIGNING_KEY`                                                                                           |
| Microsoft Graph | `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET`, `GRAPH_NOTIFICATION_URL`, `GRAPH_SUBSCRIPTION_CLIENT_STATE` |
| SharePoint      | `SHAREPOINT_SITE_ID`, `SHAREPOINT_LIST_ID`, `SHAREPOINT_ACTIVITY_LIST_ID`                                                |
| Email (SMTP)    | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`                                                          |
| Other           | `MICHAEL_EMAIL`, `LEAD_ACK_ENABLED`, `TALLY_FORM_ID`, `PORT`                                                             |

Railway also injects its own `RAILWAY_*` variables; another host will not need
them.

`GRAPH_NOTIFICATION_URL` points at the Railway domain. If the service moves,
update it and recreate the Graph subscription, or SharePoint change
notifications keep going to the dead URL.
