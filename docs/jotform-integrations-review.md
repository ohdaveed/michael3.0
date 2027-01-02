# Jotform integrations: what fits this practice

Reviewed 2026-12-07 against the as-built pipeline in `docs/client-pipeline.md`,
`webhook-server/README.md`, and `webhook-server/lib/intake-invite.js`. No code
was changed by this review. The Jotform Sign webhook findings in §3, §5 and §6
were added 2026-12-13.

> The request named "DocForms". I found no legal-sector product by that name.
> The only real match is [docforms.co](https://docforms.co/), an ambulatory
> surgery center compliance platform (AAAHC/Joint Commission/CMS, anesthesia
> consents, QAPI, credentialing, EHR sync), which has no bearing here. This
> review covers **Jotform**, the platform both of the practice's forms run on.

## 1. There are two Jotform forms, and they want different things

| Form                                      | Role                                                                                                            | Sensitivity                  |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Consultation request, `261987912769074`   | Public intake. Posts to `/webhooks/jotform`, creates the pipeline item, emails Michael, lands a Clio Grow lead. | Minimum necessary only (§8). |
| Detailed questionnaire, `INTAKE_FORM_URL` | Sent by the stage engine when an item reaches `Consult`, prefilled by `buildIntakeInviteUrl`.                   | The confidential intake.     |

Most of the value is on the **second** form. Its responses are the ones §11 G2
says should be "filed to `01 Intake` by flow", and today nothing files them.

## 2. The constraint that decides most of this

Enabling **Encrypt Form Data** on a form disables, per
[Jotform Support](https://www.jotform.com/answers/27061731-what-are-differences-between-enabling-encryption-20-and-not-enabling-encryption-20-on-forms):

| Disabled by encryption                       | Survives encryption    |
| -------------------------------------------- | ---------------------- |
| **Integrations**, all of them                | **Payment gateways**   |
| **Jotform Sign**                             | Bare submission notice |
| Approval Flows                               |                        |
| Autoresponder and customizable notifications |                        |
| Save and Continue Later                      |                        |
| PDF downloads (view and print only)          |                        |
| Form reports, digest detail, table filters   |                        |

Three consequences:

- **Do not encrypt `261987912769074`.** Its webhook is configured under
  _Settings → Integrations → Webhooks_, so encryption plausibly severs it and
  takes the pipeline item, the Clio Grow lead, and Michael's new-lead email with
  it. Unverified, so test it on a throwaway form before trusting either way.
- **The questionnaire cannot be encrypted either**, which the team already
  settled on 2026-12-07 for its own reason (clients need Save and Continue
  Later). That is what leaves its integrations available, and §3 spends them.
- **The planned encrypted SSN form** gets no integrations, no Jotform Sign, and
  no autoresponder. It cannot file itself anywhere, and it loses the
  email receipt (the Thank You page still shows). Decide who acknowledges those
  submissions, or someone sends a Social Security number and gets no email back.

The payment carve-out is the one exception, and §4 explains why not to use it.

## 3. Worth adopting

### A webhook from the questionnaire into `webhook-server`

This is the one that closes G2, and it is not a catalog integration.

Jotform does have a
[native SharePoint integration](https://www.jotform.com/help/how-to-integrate-your-form-with-sharepoint/),
and it can create a subfolder per submission named from a form field. It still
cannot do this job, for two reasons built into the pipeline:

- **Timing.** Flow E clones the client folder from `_Template` and assigns
  `MatterID` only at `Engaged (Accepted)`. When this was written the
  questionnaire went out at `Consult Held`, several stages earlier (since
  2027-01-01 it goes out at `Engaged (Accepted)`). At submission time there was no
  `MatterNumber - ShortName` folder and no `01 Intake` to write into. The
  integration picks its site, list and folder at setup, so it cannot wait for
  one. (Flow E's own text says these responses are "filed to `01 Intake`" at the
  earlier stage, which the spec should reconcile.)
- **Authentication.** Setup authenticates a user's own account. §8 requires that
  no critical flow depend on a single personal connection, which is why
  `webhook-server` uses app-only `Sites.Selected` Graph access.

`webhook-server` has neither problem. It already holds the pipeline item, has
`Sites.Selected` access, and already receives four webhooks. Give the
questionnaire a webhook into it and it can hold the response, then file it when
the folder exists. No route receives questionnaire submissions today.

The prerequisite is small: carry the **pipeline item id** into the invite URL as
a prefilled hidden field, since `buildIntakeInviteUrl` passes only `firstName`,
`lastName`, `email` and `phone` today. Use the item id rather than a matter
number, because the item id exists at `Consult Held` and `MatterID` does not.

### Jotform Sign, for the fee agreement and engagement letter

**[D11]** is still open in §14, framed as "Adobe Sign vs DocuSign". Jotform Sign
is a third option on a platform the practice already uses, which may avoid a
separate vendor subscription. Confirm the account tier first, since Jotform Sign
availability varies by plan.

Price is secondary. §6 makes `AgreementStatus = Signed` a gate the
stage engine verifies, and §10.2 chose Adobe Sign and DocuSign specifically as
**standard Power Automate connectors**, so a completion is visible to the
system. If Jotform Sign cannot report a completed signature to `webhook-server`,
`AgreementStatus` becomes Michael-asserted and the engagement gate inherits G4's
weakness.

**Webhook: available, completion semantics unverified (checked 2026-12-13).**
Jotform's
[How to Set up a Webhook With Jotform Sign](https://www.jotform.com/help/how-to-set-up-a-webhook-with-jotform-sign/)
(last updated 2026-05-27) documents a per-document webhook: _Sign Builder →
Settings → Integrations → Webhook_, one or more endpoint URLs, a 30-second
request timeout. It says the webhook sends data "whenever signing activity
happens". It does not say:

- **When it fires.** "Signing activity" could mean each signer's completion or
  only the whole document's. A joint client means two signers, and a webhook
  after the first signature must not set `AgreementStatus = Signed`. Jotform's
  [Sign guide](https://www.jotform.com/help/guide-jotform-sign/) says it keeps a
  completed copy "once all recipients have finished signing", so it tracks
  completion, but nothing ties that to the webhook.
- **What it sends.** No sample payload, so no documented document id, status or
  signer fields to match against `ESignAgreementID`.
- **How the request is authenticated.** No signature is described. A
  `?token=<secret>` query parameter, as `/webhooks/jotform` and
  `/webhooks/jotform-intake` already use, would cover it.

Settle the first two with one test before putting Jotform Sign to Michael: a
throwaway two-signer document whose webhook points at a request inspector (or a
temporary logging route), signed by each signer in turn. One request after the
second signature means completion-only; a request per signer is usable only if
the payload says how many have signed or carries a document status. This needs
the practice's Jotform account on a plan that includes Sign.

Keep §10.1 intact either way: wills, trusts, POAs, and directives are signed in
person. Do not let e-signature creep past the two documents in §10.2.

### Clio, via Zapier: contacts only

Jotform's Clio integration is **Zapier-mediated, not native** (the vendor page
says so). It can create Clio person contacts, company contacts, and matters.

Take contact creation if anything. **Leave matter creation off.** §6 gates
engagement and **[D8]** says automation never treats payment as implying
engagement, so a robot opening a matter on submission would record an
attorney-client relationship for someone Michael has not accepted, ahead of the
preliminary conflict check that §6 requires before detailed intake. Adding
Zapier also puts another processor on client contact data, which is a vendor
review item under §8 and **[D13]**.

## 4. Reject, with reasons

| Integration                                                     | Why not                                                                                                                                                                                                                                                                |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Stripe, Square, PayPal, Authorize.Net**                       | §9 puts billing, payments, and trust accounting in Clio. Advance flat fees engage **Cal. RPC 1.15**, so collecting them through a form routes client funds around Michael's trust accounting procedure **[D10]**. Encryption sparing payments does not make this safe. |
| **Google Drive, Dropbox, Box**                                  | Fail for the same timing and authentication reasons as §3's SharePoint integration, and additionally move confidential intake to a storage vendor outside the M365 tenant that §8's controls are written against.                                                      |
| **Google Sheets, Excel, Airtable**                              | Creates a second system of record beside the SharePoint `Client Pipeline` list, which §4 keeps as one row per prospective matter.                                                                                                                                      |
| **Zoom**                                                        | Schedules meetings from submissions, which is self-booking. `CLAUDE.md` forbids it: every CTA goes to the request form and Michael emails a scheduling link only after review.                                                                                         |
| **Mailchimp, Constant Contact, HubSpot, Salesforce, Pipedrive** | Pushes the name and email of someone seeking legal advice into a marketing list. That is a confidentiality problem first, and it cuts against §8's minimum necessary intake.                                                                                           |
| **Jotform Tables, Approval Flows**                              | Redundant. SharePoint is the pipeline, and the one-click Approve button in `webhook-server` already covers the approval step.                                                                                                                                          |
| **Slack**                                                       | Flow F's daily digest already exists so Michael works from one list instead of notifications.                                                                                                                                                                          |

## 5. Recommended order

1. Build the encrypted SSN form, knowing it gets no integrations, and decide who
   acknowledges those submissions.
2. Test on a throwaway form whether encryption disables webhooks. If they
   survive, the SSN form can notify `webhook-server` and the acknowledgment gap
   in item 1 closes by itself.
3. Add the pipeline item id to the questionnaire invite URL and give that form a
   webhook into `webhook-server`, which files the response once Flow E has
   created the folder. This closes G2.
4. Run the two-signer Jotform Sign webhook test in §3, then put it to Michael
   as the third **[D11]** option with the result attached. The webhook exists
   (checked 2026-12-13); when it fires and what it carries do not.
5. Only then consider Clio contact creation, with matter creation off, as a
   vendor review item.

## 6. Unverified

- Whether encryption disables **webhooks** specifically or only the named
  integrations. Decides item 2.
- Whether the **Jotform Sign** webhook fires per signer or only on document
  completion, and what its payload contains. That it can notify an external
  endpoint at all is documented (§3). Decides item 4.
- Whether the Zapier Clio app targets **Clio Grow** or **Clio Manage**. The
  practice uses Grow, and the integration page does not say.
- The account's Jotform plan tier, which governs Jotform Sign, encryption, and
  some integrations.
- Whether a native **Microsoft Teams** integration exists. It was not in the
  catalog's featured or popular listings.
