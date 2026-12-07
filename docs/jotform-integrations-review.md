# Jotform integrations: what fits this practice

Reviewed 2026-12-07 against the as-built pipeline in `docs/client-pipeline.md`,
`webhook-server/README.md`, and `webhook-server/lib/intake-invite.js`. No code
was changed by this review.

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
  settled on 2026-12-07 for a different reason (clients need Save and Continue
  Later). That is what leaves its integrations available, and §3 spends them.
- **The planned encrypted SSN form** gets no integrations, no Jotform Sign, and
  no autoresponder. It cannot file itself anywhere and cannot confirm receipt.
  Decide who acknowledges those submissions by hand, or the client hears nothing
  back after sending a Social Security number.

The payment carve-out is the one exception, and §4 explains why not to use it.

## 3. Worth adopting

### SharePoint, on the questionnaire form

Jotform has a
[native SharePoint integration](https://www.jotform.com/help/how-to-integrate-your-form-with-sharepoint/),
not only OneDrive. It can **create a subfolder per submission**, name subfolders
from form field values, and route files to different folders by condition. On
the face of it that answers G2 and part of G7.

One prerequisite blocks it. §4.5 names each matter folder
`MatterNumber - ShortName` and explicitly bars full names and legal narratives
from URLs, while `buildIntakeInviteUrl` currently prefills only `firstName`,
`lastName`, `email`, and `phone`. A field-named subfolder would therefore
either violate §4.5 or land somewhere unrelated to the matter.

The fix is small and worth doing regardless: carry the matter number or pipeline
item id into the invite URL as a prefilled hidden field, then point the
integration at that field. Until then this stays unbuilt rather than rejected.

Also weigh that it writes to SharePoint alongside `webhook-server` → Graph.
Those touch different things today (list item versus document library), so it is
a second writer rather than a double write, but it deserves a deliberate
decision rather than drift.

### Jotform Sign, for the fee agreement and engagement letter

**[D11]** is still open in §14, framed as "Adobe Sign vs DocuSign". Jotform Sign
is a third option on a platform the practice already uses, which may avoid a
separate vendor subscription. Confirm the account tier first, since Jotform Sign
availability varies by plan.

The deciding factor is not price. §6 makes `AgreementStatus = Signed` a gate the
stage engine verifies, and §10.2 chose Adobe Sign and DocuSign specifically as
**standard Power Automate connectors**, so a completion is visible to the
system. Before recommending Jotform Sign, confirm it can post a completion
webhook into `webhook-server`. If it cannot, `AgreementStatus` becomes
Michael-asserted and the engagement gate inherits G4's weakness.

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
| **Google Drive, Dropbox, Box**                                  | Same mechanism as the SharePoint integration above, with none of the benefit: they move confidential intake to a third storage vendor outside the M365 tenant the §8 controls are written against.                                                                     |
| **Google Sheets, Excel, Airtable**                              | Creates a second system of record beside the SharePoint `Client Pipeline` list, which §4 keeps as one row per prospective matter.                                                                                                                                      |
| **Zoom**                                                        | Schedules meetings from submissions, which is self-booking. `CLAUDE.md` forbids it: every CTA goes to the request form and Michael emails a scheduling link only after review.                                                                                         |
| **Mailchimp, Constant Contact, HubSpot, Salesforce, Pipedrive** | Pushes the name and email of someone seeking legal advice into a marketing list. That is a confidentiality problem before it is a tooling one, and it cuts against §8's minimum necessary intake.                                                                      |
| **Jotform Tables, Approval Flows**                              | Redundant. SharePoint is the pipeline, and the one-click Approve button in `webhook-server` already covers the approval step.                                                                                                                                          |
| **Slack**                                                       | Flow F's daily digest already exists so Michael works from one list instead of notifications.                                                                                                                                                                          |

## 5. Recommended order

1. Build the encrypted SSN form, knowing it gets no integrations, and decide who
   acknowledges those submissions.
2. Test on a throwaway form whether encryption disables webhooks. This decides
   how much risk item 1 carries elsewhere.
3. Add the matter key to the questionnaire invite URL, then wire the SharePoint
   integration to file responses into that matter's `01 Intake`. This closes G2.
4. Check whether Jotform Sign can post a completion webhook, then put it to
   Michael as the third **[D11]** option with that answer attached.
5. Only then consider Clio contact creation, with matter creation off, as a
   vendor review item.

## 6. Unverified

- Whether encryption disables **webhooks** specifically or only the named
  integrations. Decides item 2.
- Whether **Jotform Sign** can notify an external endpoint on completion.
  Decides item 4.
- Whether the Zapier Clio app targets **Clio Grow** or **Clio Manage**. The
  practice uses Grow, and the integration page does not say.
- The account's Jotform plan tier, which governs Jotform Sign, encryption, and
  some integrations.
- Whether a native **Microsoft Teams** integration exists. It was not in the
  catalog's featured or popular listings.
