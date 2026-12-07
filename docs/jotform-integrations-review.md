# Jotform integrations — what fits this practice

Reviewed 2026-12-07. Scope: Jotform's integration catalog, assessed against the
as-built pipeline in `docs/client-pipeline.md` and `webhook-server/README.md`.
No code was changed by this review.

> The request named "DocForms". No such product exists in the legal market; the
> only real match is [docforms.co](https://docforms.co/), an ambulatory surgery
> center compliance platform (AAAHC/Joint Commission/CMS, anesthesia consents,
> QAPI, credentialing, two-way EHR sync). Nothing in it applies here. This
> review covers **Jotform**, the platform the consultation request form
> (`261987912769074`) actually runs on.

## 1. The constraint that decides most of this

Enabling **Encrypt Form Data** on a Jotform form disables, per
[Jotform Support](https://www.jotform.com/answers/27061731-what-are-differences-between-enabling-encryption-20-and-not-enabling-encryption-20-on-forms):

| Disabled by encryption                     | Survives encryption    |
| ------------------------------------------ | ---------------------- |
| **Integrations** — all of them             | **Payment gateways**   |
| **Jotform Sign**                           | Bare submission notice |
| Approval Flows                             |                        |
| Autoresponder + customizable notifications |                        |
| Save and Continue Later                    |                        |
| PDF downloads (view/print only)            |                        |
| Form reports, digest detail, table filters |                        |

Two consequences, both load-bearing:

- **Never encrypt form `261987912769074`.** Its webhook to
  `/webhooks/jotform` is configured under *Settings → Integrations → Webhooks* —
  encryption would almost certainly sever it and take the whole
  SharePoint pipeline, Clio Grow lead, and Michael's new-lead email with it.
  Treat this as unverified-but-assume-true until tested on a throwaway form.
- **The planned encrypted SSN form** (open task in
  `docs/superpowers/plans/2026-12-04-lead-flow-launch.md`, Task 5) gets **no
  integrations, no Jotform Sign, and no autoresponder**. It cannot file itself
  into SharePoint and cannot confirm receipt to the client. Plan for Michael to
  acknowledge those by hand, or the client hears nothing back.

The payment-gateway carve-out is a trap rather than an opportunity — see §3.

## 2. Worth adopting

### Jotform Sign — fee agreement and engagement letter

The strongest candidate. `docs/client-pipeline.md` §10.2 already scopes
e-signature to the **fee agreement and engagement letter only**, via Adobe
Acrobat Sign or DocuSign, each needing its own paid subscription **[D11]**.
Jotform Sign covers the same two documents on a subscription the practice
already pays for.

- Keeps §10.1 intact: wills, trusts, POAs and directives stay in person. Do not
  let this creep.
- Decide against Adobe/DocuSign deliberately, not by drift — **[D11]** is
  Michael's call, and a signed fee agreement is the engagement gate in §6.
- Cannot be combined with encryption on the same form.

### Clio, via Zapier — contacts only, never matters

Jotform's Clio integration is **Zapier-mediated, not native** (the vendor page
says so outright). It can create Clio person contacts, company contacts, **and
matters**.

- Take the contact creation. It tightens what today reaches the Clio Grow Lead
  Inbox as an email.
- **Do not enable matter creation.** §6 gates engagement, and **[D8]** says the
  automation never treats payment as implying engagement. A robot that opens a
  matter on form submission creates an attorney-client relationship record for
  someone Michael has not accepted, before the conflict check (§6, **[D7]**).
- Adds Zapier as a processor touching client contact data — a vendor review item
  under the Cal Bar technology duty (§8, **[D13]**).

## 3. Reject, with reasons

| Integration                                                      | Why not                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Stripe / Square / PayPal / Authorize.Net**                     | §9 puts billing, payments and trust accounting in Clio. Advance flat fees engage **Cal. RPC 1.15**; collecting them through Jotform routes client funds around Michael's trust-accounting procedure **[D10]**. Tempting because it is the one thing encryption spares. Still no. |
| **OneDrive / Dropbox / Box / Google Drive**                       | Looks like it closes G7 (secure upload not automated). It does not: these file into one fixed destination, and §8 requires one per-matter link into that matter's `01 Intake` folder and forbids a shared intake folder. Also double-writes against `webhook-server` → Graph. |
| **Google Sheets / Excel / Airtable**                              | Creates a second system of record beside the SharePoint `Client Pipeline` list. §4 has one row per prospective matter for a reason.                                                                                                                      |
| **Zoom**                                                          | Schedules meetings from submissions — self-booking. `CLAUDE.md` forbids it: every CTA goes to the request form, and Michael emails a scheduling link only after reviewing.                                                                                |
| **Mailchimp / Constant Contact / HubSpot / Salesforce / Pipedrive** | Pushes the name and email of someone seeking legal advice into a marketing list. A confidentiality problem before it is a tooling one, and §8's minimum-necessary-intake principle cuts against it.                                                      |
| **Slack**                                                         | The practice runs on Teams, and Flow F's daily digest already exists so Michael works from one list rather than notifications.                                                                                                                           |
| **Jotform Tables / Approval Flows**                               | Redundant. SharePoint is the pipeline; the one-click Approve button in `webhook-server` already does the approval step.                                                                                                                                   |

## 4. Recommended order

1. **Build the encrypted SSN form** (already an open task) knowing it gets no
   integrations — and decide who acknowledges those submissions by hand.
2. **Test whether encryption breaks a webhook** on a throwaway form, so the
   assumption above becomes a fact.
3. **Put Jotform Sign to Michael** as the **[D11]** answer for the fee agreement
   and engagement letter, against Adobe Sign and DocuSign on cost and on
   whether Jotform is an acceptable vendor for an executed agreement.
4. **Only then** consider Clio contact creation via Zapier, with matter creation
   off, as a vendor-review item.

## 5. Unverified

- Whether encryption disables **webhooks** specifically, or only the named
  integrations. Decides item 2 above.
- Whether Jotform has a native **Microsoft Teams** integration; it was not in
  the catalog's featured or popular listings.
- Whether the Zapier Clio app targets **Clio Grow** or **Clio Manage**. The
  practice uses Grow; the integration page does not say which.
- Jotform plan limits. Jotform Sign, encryption and some integrations vary by
  tier, and the account's tier was not checked.
