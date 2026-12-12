# Fee agreement drafts (v1) — design

Date: 2026-12-12. Status: built behind `FEE_AGREEMENT_DRAFTS_ENABLED`, off.
Plan and options: the "Fee agreement automation plan" Claude Doc (project
"mike"). David chose "repo drafts, Clio sends" on 2026-12-12.

## Goal

Stop Michael hand-editing a Word master for every client. When he is ready
to engage someone, the service fills his approved template and puts a draft
in front of him. **v1 never contacts the client.** Michael reviews the
draft and sends it from Clio, as he does today.

## How Michael sends today

He edits the master in Word, uploads the PDF to the client's Clio Manage
matter and sends it with Clio e-signature, which runs on Dropbox Sign under
his account. The signed PDF is filed back into Clio automatically. v1
leaves that unchanged.

## Flow

```
Stage → "Fee Agreement Draft" (Michael)
  └─ stage engine (lib/stage-engine.js)
       ├─ off → email Michael: draft by hand
       ├─ fields missing → email Michael what to fill (once); case retries on next save
       └─ on → download Single/Joint template (site Documents library)
              → fill (lib/fee-agreement.js, docxtemplater)
              → upload DOCX, convert to PDF via Graph, upload PDF
              → email Michael: links + warnings + review checklist
Michael → edits if needed → sends from Clio → Stage "Fee Agreement Sent"
```

The stage sits between `Intake Under Review` and `Fee Agreement Sent`.
Michael moving the item there is the request for a draft, the same pattern
as `Consult Held`.

## Inputs

| Column                 | Type     | Required | Notes                                                   |
| ---------------------- | -------- | -------- | ------------------------------------------------------- |
| `FirstName`/`LastName` | text     | yes      | Existing                                                |
| `Email`                | text     | yes      | Existing                                                |
| `JointClient*Name`     | text     | no       | Existing; both set → Joint template                     |
| `AlternateEmail`       | text     | no       | Existing; the joint client's email (warning if missing) |
| `DesiredProduct*`      | text     | no       | Existing; unspecific product → scope warning            |
| `FeeQuoted`            | currency | yes      | In spec §4.1, **added to site.json here**               |
| `FeeFirstInstallment`  | currency | no       | New. Default: half in whole dollars, odd dollar second  |
| `FeeOperatingAccount`  | Yes/No   | no       | New. Default No: advance fees held in trust             |

## Decisions

- **Template outside the repo.** The wording is Michael's legal text and is
  still being revised. The repo holds only the tag list
  (`docs/fee-agreement-template.md`); tests build a throwaway .docx.
- **Unknown tags fail the draft.** docxtemplater's `nullGetter` records any
  tag the data does not supply, and the case fails with an `[ALERT]` naming
  it. A blank in a fee agreement is worse than no draft.
- **Missing fields do not use the generic alert.** The handler emails a
  specific "fill these in" note and throws an error marked
  `alreadyNotified`. The case is recorded `Failed`, `PreviousStage` is not
  advanced, and the next change notification for the item (Michael saving
  the missing field) runs it again. Repeat notes are suppressed in memory
  while the problem list is unchanged.
- **PDF is best effort.** Graph converts .docx up to 2 MB. If it fails, the
  Word draft still goes out and the email says to save as PDF.
- **Re-entry does not redraft.** The event key is `item|stage|TimelineVersion`,
  so moving out of the stage and back is a no-op once it has succeeded.
  Michael edits the Word draft instead. Revisit if regeneration is needed.
- **Pricing is not checked.** The site's prices live in `public/js/pricing.js`,
  which Railway cannot read, and Michael may quote differently. The fee is
  whatever he enters.

## Web form (added 2026-12-12)

David asked for a way to make the draft without SharePoint. `GET/POST
/fee-agreement` on the Railway service is a form behind HTTP Basic Auth
(`lib/fee-agreement-page.js`). It maps its fields onto the same pipeline
field names, runs the same `buildFeeAgreementData` and
`renderFeeAgreement`, and returns the Word draft as a download. It saves
nothing and emails nobody; the only Graph call reads the template.

Why on Railway and not a page on lehr-law.com behind the site's `.htaccess`
login: the filling runs on the server, so a Bluehost page would still need
a second, cross-origin login on the Railway endpoint. One login on one host
is simpler.

Safeguards: off unless `FEE_AGREEMENT_PAGE_USER`, a
`FEE_AGREEMENT_PAGE_PASSWORD` of at least 16 characters and both templates
are set; constant-time credential check; 30 requests per 15 minutes per
address; refuses plain http behind the proxy before asking for the
password; refuses cross-site POSTs (`Sec-Fetch-Site`, `Origin`); private
page headers; logs only `joint`.

## Not in v1

- Sending for signature, and tracking `AgreementStatus`. v2 option: an
  "Approve and send" link through the Dropbox Sign API, whose
  `signature_request_all_signed` callback would set `AgreementStatus =
Signed` and file the signed PDF. Needs Michael's OK on the API plan.
- Writing anything to Clio. PR #253's Clio client is read-only.

## Permissions

Uses the existing Graph app (`Sites.Selected` with write on the Lehr Law
Practice site). Reading and writing that site's Documents library falls
under the same grant. **Unverified:** Graph documents `Files.ReadWrite.All`
as the least-privileged application permission for `?format=pdf`; test the
conversion under `Sites.Selected` before switching on. If it is refused, the
Word draft still arrives.

## Test plan

`lib/fee-agreement.test.js` (values, installments, warnings, rendering,
split runs, unknown and broken tags, file names, checklist, emails),
`lib/drive-files.test.js` (Graph paths), `lib/graph-client.test.js` (buffer
responses), `lib/stage-engine.test.js` (single, joint, PDF failure, missing
fields and retry, template error, switched off, email failure),
`lib/fee-agreement-page.test.js` (login parsing and check, settings gate,
form mapping, escaping, warning confirmation) and the `/fee-agreement` tests
in `server.test.js` (off without a login, 401s, http refused, single and
joint downloads, problems, warnings then download, cross-site refused,
template and SharePoint failures).
