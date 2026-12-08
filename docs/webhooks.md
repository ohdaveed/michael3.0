# External Webhooks & CI/CD Status Notifications

This document provides setup instructions for configuring deployment status notifications via GitHub Actions and integrating Tally contact form submissions with external services (such as Relay.app, Zapier, Clio, and Slack).

---

## Table of Contents

1. [GitHub Actions CI/CD Deployment Notifications](#1-github-actions-cicd-deployment-notifications)
   - [Workflow Details](#workflow-details)
   - [Payload Structure](#payload-structure)
   - [Configuring the DEPLOY_WEBHOOK_URL Secret](#configuring-the-deploy_webhook_url-secret)
2. [Tally Contact Form Webhook Integration](#2-tally-contact-form-webhook-integration)
   - [Form Implementation](#form-implementation)
   - [Configuring Tally Webhooks](#configuring-tally-webhooks)
   - [Integrating with Relay.app (preferred)](#integrating-with-relayapp-preferred)
   - [Integrating with Zapier](#integrating-with-zapier)
   - [Connecting to Clio (Legal CRM)](#connecting-to-clio-legal-crm)
   - [Setting up Slack Notifications](#setting-up-slack-notifications)
3. [Jotform Consultation Request Webhook](#3-jotform-consultation-request-webhook)

---

## 1. GitHub Actions CI/CD Deployment Notifications

The GitHub Actions workflow defined in [.github/workflows/deploy.yml](../.github/workflows/deploy.yml) automatically compiles the static site using Vite and deploys the files to the Bluehost server via FTPS on every push to the `main` branch.

To provide real-time updates of the build and deployment pipeline, we have configured custom post-deployment steps that trigger a webhook notification on both success and failure events.

### Workflow Details

The workflow checks for the presence of the `DEPLOY_WEBHOOK_URL` repository secret. If it is configured, a payload containing build and commit details is POSTed to the webhook endpoint using `curl`.

- **Success Notification Step:** Runs only if all preceding build and deployment steps succeed.
- **Failure Notification Step:** Runs if any build or deployment step fails.

### Payload Structure

The webhook payload is sent in JSON format (`Content-Type: application/json`). Below is an example payload:

```json
{
  "status": "success",
  "repository": "owner/repository-name",
  "branch": "main",
  "run_id": "1234567890",
  "run_url": "https://github.com/owner/repository-name/actions/runs/1234567890",
  "actor": "github-username",
  "commit": "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0",
  "commit_message": "feat: update legal practice area services"
}
```

> [!NOTE]
> If the workflow is run manually via `workflow_dispatch`, the `commit_message` will default to `"Triggered manually or no head commit info"`.

### Configuring the DEPLOY_WEBHOOK_URL Secret

To activate these notifications, follow these steps to add the secret to your GitHub repository:

1. **Generate your webhook URL:**
   - **Slack:** Set up an _Incoming Webhook_ app in your workspace and copy the URL.
   - **Discord:** Go to Channel Settings > Integrations > Webhooks, create a new webhook, and copy the URL.
   - **Zapier / Make:** Create a webhook trigger (e.g., "Webhooks by Zapier" with the "Catch Hook" trigger) and copy the URL.
2. **Access your GitHub repository:**
   - Go to your repository page on GitHub.
3. **Navigate to Secrets:**
   - Click on the **Settings** tab.
   - In the left sidebar, expand **Secrets and variables** and click **Actions**.
4. **Create the Secret:**
   - Click the **New repository secret** button.
   - **Name:** `DEPLOY_WEBHOOK_URL`
   - **Value:** Paste the webhook URL you copied in Step 1.
5. **Save:**
   - Click **Add secret**. Subsequent workflow runs will now trigger notifications to this endpoint.

---

## 2. Tally Contact Form Webhook Integration

**Both Tally forms are retired, so this section is history.** The contact page embeds the Jotform consultation request form (see [section 3](#3-jotform-consultation-request-webhook)), and the intake questionnaire is a Jotform too (see [section 4](#4-jotform-intake-questionnaire-webhook)).

The server's `/webhooks/tally` route does still exist, but it cannot accept the questionnaire and never could: it 400s `{"error":"Unknown form"}` unless `formId` matches `TALLY_FORM_ID` (default `4ax92A`, the retired **contact** form), 400s on any `form_source` other than `lehr-law-contact`, and then runs the contact-lead path, creating a `New Inquiry` row and emailing Michael. Keep the steps below only for reference on how Tally webhooks were wired.

### Form Implementation

[public/contact.html](../public/contact.html) embeds Jotform form **`261987912769074`**, loaded by [public/js/jotform-embed.js](../public/js/jotform-embed.js); every "Request a consultation" button on the site links to it, and there is no self-booking. The former inline Tally contact form **`4ax92A`** and the former Tally intake questionnaire **`q4MKYO`** are both retired; `q4MKYO` appears in no code. The canonical field contract (field names, hidden fields, and the service-label-to-product-code mapping) lives in [docs/client-pipeline.md §3](./client-pipeline.md) and [public/js/product-contract.json](../public/js/product-contract.json) — read it before changing form fields or building consumers.

### Configuring Tally Webhooks

1. Log in to the [Tally dashboard](https://tally.so/) and open the form. Neither `4ax92A` nor `q4MKYO` receives submissions any more, so this is reference only.
2. Go to **Integrations → Webhooks** and click **Connect**.
3. Paste the destination URL (a Relay.app webhook trigger, Power Automate endpoint, or Zapier catch hook) and save.
4. Submit a test entry; the endpoint receives a JSON payload with a `data.fields` array (one entry per question, keyed by label) plus `submissionId` — use `submissionId` for idempotency, and validate the hidden `form_source` field before processing.

### Integrating with Relay.app (preferred)

Relay.app has a **native Tally trigger**, so no webhook plumbing is needed:

1. In Relay.app, create a workflow with the trigger **Tally → New form submission** and connect the Tally account.
2. Select the form (both `4ax92A` and `q4MKYO` are retired, so this is reference only), then map fields per the intake flow spec (Flow D) in [docs/client-pipeline.md](./client-pipeline.md): validate `form_source`, map `Service needed` → `product_code` via the contract table, and create/update the SharePoint pipeline row.

### Integrating with Zapier

1. Create a Zap with **Webhooks by Zapier → Catch Hook** and copy the webhook URL, or use Zapier's native **Tally** trigger.
2. If using the catch hook, paste the URL into the form's **Integrations → Webhooks** in Tally.
3. Test by submitting the form. The retired contact form `4ax92A` sent the fields `First name`, `Last name`, `Email`, `Phone`, `Service needed`, `Message`, plus the hidden `form_source`, `contract_version`, and `page` fields.

### Connecting to Clio (Legal CRM)

**Direct webhook integration (historical for the contact form):** the retired Tally contact form (`4ax92A`) was pointed at `https://<your-railway-url>/webhooks/tally`, and the route still forwards a submission server-to-server to Clio Grow's Lead Inbox API — but only one from `TALLY_FORM_ID` carrying `form_source=lehr-law-contact`; anything else 400s before reaching Clio — (`POST https://grow.clio.com/inbox_leads`) with `from_source: "Website Contact Form"` whenever `CLIO_GROW_INBOX_TOKEN` is configured in Railway. A duplicate redelivery matched by `TallySubmissionID` in SharePoint skips **only the Clio Grow submit**; Michael's notification is re-sent regardless, and so is the client acknowledgment when `LEAD_ACK_ENABLED` is true. Clio Grow outages trigger an `[ALERT] Clio Grow sync failed` email without failing Tally's `200 OK` webhook response.

**Alternative via Zapier or Relay.app (optional):**

1. **Prerequisites:** a Clio account and a Zapier or Relay.app workflow triggered by the Tally form (above).
2. Add a **Clio** (or **Clio Grow**) action — e.g., **Create Person Contact** or **Create Lead** — and authenticate.
3. Map the Tally fields to Clio:
   - `First Name` → `First name`
   - `Last Name` → `Last name`
   - `Email Address` → `Email`
   - `Phone Number` → `Phone`
   - `Description / Details` → `Message` (and `Service needed` for the matter type)
4. Test, then enable. Note the system-of-record split in [docs/client-pipeline.md §9](./client-pipeline.md): the SharePoint list is the operational pipeline; Clio is billing and trust accounting.

### Setting up Slack Notifications

Tally has a native Slack integration: in the form's **Integrations** tab, connect **Slack**, choose the channel, and each submission posts a summary. For Discord or richer formatting, route through the Relay.app/Zapier workflow instead.

> [!NOTE]
> The previous Web3Forms integration is retired. If the old Web3Forms access key is still active in its dashboard, revoke it — the form no longer references it, but the key itself remains usable server-side until revoked.

---

## 3. Jotform Consultation Request Webhook

The Jotform consultation request form (`261987912769074`) is delivered to the `webhook-server` endpoint `POST /webhooks/jotform` (see [webhook-server/README.md](../webhook-server/README.md)). Jotform cannot sign webhook requests, so authentication is a shared secret in the URL.

1. Generate a secret with `openssl rand -hex 32` and set it in Railway as `JOTFORM_WEBHOOK_SECRET` (optionally `JOTFORM_FORM_ID`; it defaults to `261987912769074`). Never commit it. With the variable unset, every request gets `401`.
2. In Jotform, open the form and go to **Settings → Integrations → Webhooks**.
3. Add the webhook URL:
   ```
   https://<railway-host>/webhooks/jotform?token=<JOTFORM_WEBHOOK_SECRET>
   ```
4. Submit a test entry. The server accepts it only when `formID` matches and the hidden field `form_source` is `lehr-law-contact` (hidden-field defaults: `form_source=lehr-law-contact`, `contract_version=3`, `page=contact`; the website AI agent submits with `page=ai-agent`).

A valid submission follows the same path as a Tally one: SharePoint pipeline sync, Michael's notification email, the Clio Grow Lead Inbox (source `"Website Consultation Request"`), and the optional `DOWNSTREAM_URL` forward. A Clio Grow failure emails Michael an `[ALERT] Clio Grow sync failed` notice. Jotform submission IDs are stored in the SharePoint column `TallySubmissionID` (the name is historical). A detected duplicate skips **only** the Clio Grow submit: Michael's notification goes out again, and so does the client acknowledgment when `LEAD_ACK_ENABLED` is true. The check also depends on exactly one open row matching the email, so a redelivery after the row closed creates a second row.

The token is part of the URL, so treat the full URL as a secret: enter it in Jotform's settings only, never in chat, docs, or screenshots.

---

## 4. Jotform Intake Questionnaire Webhook

The intake questionnaire (Jotform `263405479823060`) posts to a second route,
`POST /webhooks/jotform-intake`, which marks the pipeline row as having
received it. The by-hand setup steps are §5 of
[docs/jotform-questionnaire-setup.md](./jotform-questionnaire-setup.md); this
is what the server expects.

1. The destination is:

   ```
   https://<railway-host>/webhooks/jotform-intake?token=<JOTFORM_INTAKE_WEBHOOK_SECRET>
   ```

   A separate secret from `JOTFORM_WEBHOOK_SECRET`, and as with the request
   form the whole URL is a secret.

2. **The route registers only when both `JOTFORM_INTAKE_WEBHOOK_SECRET` and
   `INTAKE_FORM_URL` are set**, because the form ID it checks is derived from
   that URL. Set the secret alone and Jotform's calls 404.

3. The form must carry a **hidden field with unique name `lead_id`**, which
   the invite link fills with an HMAC-signed token, and its email field must
   use the unique name `emailaddress`. A valid token is the only thing that
   identifies a row: there is no lookup by email address, and the submitted
   email is checked against the row's own. A submission with a missing,
   expired or forged token, or a mismatched email, is emailed to Michael as
   `[NEEDS MANUAL ENTRY]`; nothing is written.

4. On success the row's `IntakeReceived` and `IntakeReceivedAt` are set and a
   `Pipeline Activity` record is appended. **Those two SharePoint columns
   have never been created**, and without them every write fails with a 400.

Checking it: `GET /` reports nothing about this route, but the startup log's
`intakeWebhook` flag records whether the route was actually registered, so
`true` there means it exists. That the route exists is not proof a submission
lands, because the two SharePoint columns above are still missing; confirm
that part with a real submission.
