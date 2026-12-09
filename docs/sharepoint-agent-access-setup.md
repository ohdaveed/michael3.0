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

## 2. Add the permission and consent to it

1. In the app → **API permissions** → **Add a permission** → **Microsoft Graph** → **Application permissions**.
2. Search for and add **`Sites.Selected`**.
3. For site-design work (views, navigation, site settings), also add it under SharePoint's own API: **Add a permission** → **Microsoft APIs** → **SharePoint** → **Application permissions** → **`Sites.Selected`**. The site grant in section 3 covers both APIs. Add nothing else.
4. Remove the default delegated `User.Read` permission if it was added; the agent does not sign in as a user.
5. Select **Grant admin consent for** your organization and confirm. The status column should read "Granted".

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

| Role     | Allows                                                                  | Use when                                                                                                                              |
| -------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `read`   | Reading items                                                           | The agent only needs to look things up.                                                                                               |
| `write`  | Reading, creating, editing and deleting items                           | **Default.** Covers maintaining list items.                                                                                           |
| `manage` | `write`, plus creating and changing lists, libraries, columns and views | Only for site-design work, such as adding a library or a column. Grant it for that task, then `PATCH` the permission back to `write`. |

For a whole site, Graph accepts `read`, `write`, `manage` and `fullcontrol`. The selected-permissions overview also lists `owner`, but a site-level request with `owner` returns `400 Bad Request` (tested 2026-12-09); `owner` applies to lists and containers. Never grant `fullcontrol` to the agent: it includes the right to change who has access.

To change the role later, send `PATCH https://graph.microsoft.com/v1.0/sites/{site-id}/permissions/{permission-id}` with a body such as `{ "roles": ["manage"] }`. The permission ID is the `id` returned when the grant was created, or listed by `GET …/sites/{site-id}/permissions`.

Granting a `Sites.Selected` permission itself requires a Global Administrator, or an app holding `Sites.FullControl.All`, which is why step 3 runs as an admin.

Confirm the grant took:

```http
GET https://graph.microsoft.com/v1.0/sites/{site-id}/permissions
```

The agent's app should be listed once, with the role you chose. The webhook server's own app (`Lehr Law Webhook Server`) should still be listed separately with `write`; do not change it.

## 4. Create a credential

Use a certificate, not a client secret. SharePoint's own REST API, which site-design work needs for views and navigation, accepts app-only calls only with a certificate, and a certificate's private key never has to be typed or pasted anywhere.

Generate it on the machine that runs the agent, with the private key going straight into Doppler (step 5) and the local copy deleted:

```bash
umask 077
openssl req -x509 -newkey rsa:2048 -sha256 -nodes -days 180 \
  -subj "/CN=Lehr Law Coding Agent (Client Pipeline)" -keyout key.pem -out cert.pem
doppler secrets set AGENT_GRAPH_CERT_PRIVATE_KEY --project lehr-law-agent --config prd --no-interactive < key.pem >/dev/null
doppler secrets set AGENT_GRAPH_CERT_PEM --project lehr-law-agent --config prd --no-interactive < cert.pem >/dev/null
shred -u key.pem
openssl x509 -in cert.pem -outform der -out agent.cer
openssl x509 -in cert.pem -noout -enddate -fingerprint -sha1
```

Upload `agent.cer` (the public half only) in the app → **Certificates & secrets** → **Certificates** → **Upload certificate**, and check that the thumbprint Entra shows matches the SHA-1 fingerprint printed above. Keep the validity at 180 days or less.

## 5. Store the credential

The agent reads credentials from **Doppler** at run time; they are never pasted into chat, committed to the repo, or written into a file in the project.

1. Create a Doppler project for this repo's agent access, `lehr-law-agent`, with a `prd` config. (None of the other Doppler projects covers this repo.)
2. Add these secrets (the two certificate entries come from step 4):

   | Secret                         | Value                               |
   | ------------------------------ | ----------------------------------- |
   | `AGENT_GRAPH_TENANT_ID`        | Directory (tenant) ID from step 1   |
   | `AGENT_GRAPH_CLIENT_ID`        | Application (client) ID from step 1 |
   | `AGENT_GRAPH_CERT_PRIVATE_KEY` | The certificate's private key (PEM) |
   | `AGENT_GRAPH_CERT_PEM`         | The certificate's public half (PEM) |
   | `AGENT_SHAREPOINT_SITE_ID`     | The site ID from step 3             |
   | `AGENT_SHAREPOINT_LIST_ID`     | The Client Pipeline list ID (below) |

3. Leave `AGENT_GRAPH_CERT_PRIVATE_KEY` at Doppler's default visibility. **Restricted** visibility would block it: a restricted value cannot be read by a personal or CLI token, and the agent reads the key through `doppler run` with the CLI token. Protect it instead by keeping the `lehr-law-agent` project's access to the person running the agent.

Find the list ID:

```http
GET https://graph.microsoft.com/v1.0/sites/{site-id}/lists?$select=id,displayName
```

These names are deliberately different from the webhook server's `GRAPH_*` and `SHAREPOINT_*` variables, so the two identities cannot be swapped by accident.

## 6. Check it works

Save this as `agent_check.py` outside the repo. It signs in as the app with the certificate, reads one Client Pipeline item and prints only status codes, never the token or any list data:

```python
import base64, hashlib, json, os, time, uuid, urllib.parse, urllib.request, urllib.error
import jwt
from cryptography import x509
from cryptography.hazmat.primitives.serialization import Encoding

e = os.environ
tenant, client = e["AGENT_GRAPH_TENANT_ID"], e["AGENT_GRAPH_CLIENT_ID"]
cert = x509.load_pem_x509_certificate(e["AGENT_GRAPH_CERT_PEM"].encode())
x5t = base64.urlsafe_b64encode(hashlib.sha1(cert.public_bytes(Encoding.DER)).digest()).decode().rstrip("=")
token_url = f"https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token"
now = int(time.time())
assertion = jwt.encode(
    {"aud": token_url, "iss": client, "sub": client, "jti": str(uuid.uuid4()), "nbf": now, "exp": now + 300},
    e["AGENT_GRAPH_CERT_PRIVATE_KEY"], algorithm="RS256", headers={"x5t": x5t})
body = urllib.parse.urlencode({
    "client_id": client, "scope": "https://graph.microsoft.com/.default", "grant_type": "client_credentials",
    "client_assertion_type": "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
    "client_assertion": assertion}).encode()
try:
    token = json.load(urllib.request.urlopen(urllib.request.Request(token_url, data=body)))["access_token"]
except urllib.error.HTTPError as err:
    raise SystemExit(f"token: {err.code}")
print("token: 200")
url = (f"https://graph.microsoft.com/v1.0/sites/{e['AGENT_SHAREPOINT_SITE_ID']}"
       f"/lists/{e['AGENT_SHAREPOINT_LIST_ID']}/items?$top=1&$select=id")
try:
    print("list read:", urllib.request.urlopen(urllib.request.Request(url, headers={"Authorization": "Bearer " + token})).status)
except urllib.error.HTTPError as err:
    print("list read:", err.code)
```

Run it:

```bash
doppler run --project lehr-law-agent --config prd -- \
  uv run --no-project --with pyjwt --with cryptography python -I agent_check.py
```

`list read: 200` means the grant works. `403` means step 3 has not taken effect for this app. A token error of `401` means the certificate upload in step 4 is missing, or its thumbprint doesn't match the stored key.

## Optional: a test list

To let the agent build and check changes without touching real leads, either:

- create a copy of the Client Pipeline list in the same site (List settings → **Save list as template**, or recreate the columns), named `Client Pipeline (TEST)`, and give the agent its ID as `AGENT_SHAREPOINT_LIST_ID` until it is trusted with the real one; or
- create a separate test site and grant the agent's app `write` on that site only.

The webhook server only watches the real list, so changes to a test list trigger no emails.

## Revoking or rotating

- **Revoke immediately:** delete the app's permission on the site (`DELETE https://graph.microsoft.com/v1.0/sites/{site-id}/permissions/{permission-id}`), or delete the app registration. Either stops the agent at once; the webhook server is unaffected.
- **Rotate:** set a reminder a month before the certificate expires. Generate a new certificate as in step 4 (which overwrites both Doppler entries), upload it, run the check in step 6, then delete the old certificate from the app.
