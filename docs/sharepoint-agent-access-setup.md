# Giving the coding agent write access to the Client Pipeline list

_Checked against Microsoft Learn on 2026-12-09: app registration labels, the site-permission request body, and the role names._

Instructions for the Microsoft 365 administrator of the lehr-law.com tenant. They give an AI coding agent, used to maintain this repo, permission to read and write items in the SharePoint **Client Pipeline** list, and nothing else in the tenant.

The agent cannot do this itself. Its existing Microsoft 365 connector is read-only (`Sites.Read.All`, `Files.Read.All` and similar), and that connector has no tool for list items at all. This setup gives it a separate, narrowly scoped identity instead.

## What this grants, and what it does not

- **Grants:** read and write on list items in the one SharePoint site that holds the Client Pipeline list.
- **Does not grant:** any other site, OneDrive, mail, calendars, Teams, or users. `Sites.Selected` starts with access to no site at all, and step 3 adds exactly one.
- **Separate from the webhook server.** The agent gets its own app registration, so its writes show under their own name in SharePoint's audit log and version history, and it can be revoked without touching the live service.

## Read this before granting write

The webhook server subscribes to changes on the Client Pipeline list (the Flow E stage engine, `/webhooks/graph-pipeline`). It treats **any** change the same way, whoever makes it. An agent that edits an item's `Stage`, or creates an item, can trigger the same emails to Michael or the client, and the same ledger entries, that a manual edit would. For that reason:

- The agent asks for approval before each write, and says which item and which fields it will change.
- Testing happens on a **test list** or a test site first (see "Optional: a test list" below), never on real leads.

## 1. Create the app registration

1. Open the [Microsoft Entra admin center](https://entra.microsoft.com) and sign in with a lehr-law.com admin account. In the left menu, open **Entra ID** → **App registrations** (older layouts: **Identity** → **Applications** → **App registrations**), or go straight to [App registrations](https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade). Select **New registration**.
2. **Name:** `Lehr Law Coding Agent (Client Pipeline)`. **Supported account types:** the single-tenant option. Current versions of the page label it **Single tenant only – <your organization>**; older versions say **Accounts in this organizational directory only (… – Single tenant)**. Do not pick a multitenant or personal-account option. If every option mentions personal Microsoft accounts, you are signed in with the wrong account. Leave the redirect URI empty. Select **Register**.
3. From the app's **Overview** page, note the **Application (client) ID** and the **Directory (tenant) ID**.

## 2. Add the one permission and consent to it

1. In the app → **API permissions** → **Add a permission** → **Microsoft Graph** → **Application permissions**.
2. Search for and add **`Sites.Selected`**. Add nothing else.
3. Remove the default delegated `User.Read` permission if it was added; the agent does not sign in as a user.
4. Select **Grant admin consent for** your organization and confirm. The status column should read "Granted".

## 3. Grant the app access to the one site

`Sites.Selected` gives no site access until it is granted per site. A tenant admin does this once, for example in [Graph Explorer](https://developer.microsoft.com/graph/graph-explorer) signed in as an admin, after consenting Graph Explorer to `Sites.FullControl.All` for that session.

Find the site ID:

```http
GET https://graph.microsoft.com/v1.0/sites/{tenant}.sharepoint.com:/sites/{site-name}
```

Then grant the agent's app **write** on that site:

```http
POST https://graph.microsoft.com/v1.0/sites/{site-id}/permissions
Content-Type: application/json

{
  "roles": ["write"],
  "grantedToIdentities": [{
    "application": {
      "id": "{agent-app-client-id}",
      "displayName": "Lehr Law Coding Agent (Client Pipeline)"
    }
  }]
}
```

**Choosing the role:**

| Role    | Allows                                                     | Use when                                                                                                                                                          |
| ------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read`  | Reading items                                              | The agent only needs to look things up.                                                                                                                           |
| `write` | Reading, creating, editing and deleting items              | **Default.** Covers maintaining list items.                                                                                                                       |
| `owner` | Site-owner level: `write`, plus managing lists and columns | Only for a specific schema change, such as adding a column. Grant it for that task, then `PATCH` the permission back to `write` (or delete and re-grant `write`). |

Microsoft Graph's current documentation lists four roles: `read`, `write`, `owner` and `fullcontrol` ([selected permissions overview](https://learn.microsoft.com/graph/permissions-selected-overview)). Some older SharePoint articles list `manage` in place of `owner`; use `owner`. Never grant `fullcontrol` to the agent: it includes the right to change who has access.

Granting a `Sites.Selected` permission itself requires a Global Administrator, or an app holding `Sites.FullControl.All`, which is why step 3 runs as an admin.

Confirm the grant took:

```http
GET https://graph.microsoft.com/v1.0/sites/{site-id}/permissions
```

The agent's app should be listed once, with the role you chose. The webhook server's own app (`Lehr Law Webhook Server`) should still be listed separately with `write`; do not change it.

## 4. Create a credential

A certificate is the stronger choice; a client secret is acceptable if it expires soon.

- **Certificate (preferred):** generate a self-signed certificate, upload the public `.cer` under **Certificates & secrets** → **Certificates**, and give the private key to the person running the agent through the secret store in step 5. Never email it.
- **Client secret:** **Certificates & secrets** → **Client secrets** → **New client secret**. Set the expiry to **6 months or less**. Copy the value immediately; Entra shows it only once.

## 5. Store the credential

The agent reads credentials from **Doppler** at run time; they are never pasted into chat, committed to the repo, or written into a file in the project.

1. Create a Doppler project for this repo's agent access, for example `lehr-law-agent`, with a `prd` config. (None of the existing Doppler projects covers this repo.)
2. Add these secrets:

   | Secret                      | Value                                                   |
   | --------------------------- | ------------------------------------------------------- |
   | `AGENT_GRAPH_TENANT_ID`     | Directory (tenant) ID from step 1                       |
   | `AGENT_GRAPH_CLIENT_ID`     | Application (client) ID from step 1                     |
   | `AGENT_GRAPH_CLIENT_SECRET` | The secret value from step 4 (or the certificate's key) |
   | `AGENT_SHAREPOINT_SITE_ID`  | The site ID from step 3                                 |
   | `AGENT_SHAREPOINT_LIST_ID`  | The Client Pipeline list ID (below)                     |

3. Set **restricted visibility** on `AGENT_GRAPH_CLIENT_SECRET` in the Doppler dashboard.

Find the list ID:

```http
GET https://graph.microsoft.com/v1.0/sites/{site-id}/lists?$select=id,displayName
```

These names are deliberately different from the webhook server's `GRAPH_*` and `SHAREPOINT_*` variables, so the two identities cannot be swapped by accident.

## 6. Check it works

The person running the agent can confirm read access without writing anything:

```bash
doppler run --project lehr-law-agent --config prd -- \
  sh -c 'curl -s -o /dev/null -w "%{http_code}\n" \
    -H "Authorization: Bearer $(curl -s -X POST \
      "https://login.microsoftonline.com/$AGENT_GRAPH_TENANT_ID/oauth2/v2.0/token" \
      -d "client_id=$AGENT_GRAPH_CLIENT_ID" \
      --data-urlencode "client_secret=$AGENT_GRAPH_CLIENT_SECRET" \
      -d "scope=https://graph.microsoft.com/.default" \
      -d "grant_type=client_credentials" | jq -r .access_token)" \
    "https://graph.microsoft.com/v1.0/sites/$AGENT_SHAREPOINT_SITE_ID/lists/$AGENT_SHAREPOINT_LIST_ID/items?\$top=1"'
```

`200` means the grant works. `403` means step 3 has not taken effect for this app; `401` means the credential is wrong or expired. The command prints only the status code, never the token or any list data.

## Optional: a test list

To let the agent build and check changes without touching real leads, either:

- create a copy of the Client Pipeline list in the same site (List settings → **Save list as template**, or recreate the columns), named `Client Pipeline (TEST)`, and give the agent its ID as `AGENT_SHAREPOINT_LIST_ID` until it is trusted with the real one; or
- create a separate test site and grant the agent's app `write` on that site only.

The webhook server only watches the real list, so changes to a test list trigger no emails.

## Revoking or rotating

- **Revoke immediately:** delete the app's permission on the site (`DELETE https://graph.microsoft.com/v1.0/sites/{site-id}/permissions/{permission-id}`), or delete the app registration. Either stops the agent at once; the webhook server is unaffected.
- **Rotate:** set a reminder a month before the secret or certificate expires. Create the new credential, update `AGENT_GRAPH_CLIENT_SECRET` in Doppler, run the check in step 6, then delete the old credential from the app.
