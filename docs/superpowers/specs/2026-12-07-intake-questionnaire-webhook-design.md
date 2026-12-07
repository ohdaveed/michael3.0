# Intake questionnaire webhook: design

Approved 2026-12-07. Small change. Scope: `webhook-server/` and docs only.

## Intent

When a client submits the estate planning questionnaire, nothing tells the
pipeline. `IntakeReceived(At)` exists as a column (§4.1) and Flow G's nudges
watch it, but no code sets it, so Michael learns a questionnaire arrived by
noticing it in Jotform. This closes that loop.

`docs/client-pipeline.md` §5 already specifies the flow: "match the row by the
hidden `lead_id`/`matter` fields (fall back to email), set `IntakeReceived`, and
file the submission (and any uploaded documents) into the matter's `01 Intake`
folder." This builds the first two thirds of that sentence.

## Goals

- A questionnaire submission marks its pipeline row as received, idempotently.
- Michael is told, with no confidential detail in the notification.
- A submission that cannot be matched is surfaced rather than dropped.

## Non-goals

- Filing the submission into `01 Intake`. See Constraints.
- Reading, storing or forwarding questionnaire answers.
- Any change to the Jotform forms, which this repo must not edit.

## Anti-goals

- Writing client answers into a log, an email body, or a SharePoint text column.
- Creating a matter, advancing a stage, or touching an engagement gate.

## Constraints

- **Folder timing.** Flow E clones the client folder from `_Template` and assigns
  `MatterID` only at `Engaged (Accepted)`, while the questionnaire goes out at
  `Consult Held`. At submission time there is no `01 Intake` to write into, and
  `stage-engine.js` already records that responses "land in Jotform (and Clio),
  not the not-yet-created client folder". Filing is therefore a later increment.
- **Form state.** The live questionnaire is `263405479823060`. Its unique field
  names are still on the manual click list in `docs/jotform-questionnaire-setup.md`,
  and prefill is unverified (Task 5 is blocked on David). So the hidden `lead_id`
  field and the webhook URL are click-list items, and this change cannot be
  verified end to end from the repo.
- **Privacy.** `lib/logger.js` redacts by key name only, so no contact detail may
  be interpolated into a log message (`CLAUDE.md`).
- **Deploy.** Merging redeploys Railway, so the route must be inert until
  configured.

## Approaches

1. **Jotform's native SharePoint integration.** Rejected. Its destination site,
   list and folder are chosen at setup, so it cannot target a folder that does
   not exist yet, and its setup authenticates one person's account, which §8
   forbids for a critical flow (`webhook-server` uses app-only `Sites.Selected`).
2. **Inbound webhook into `webhook-server` that sets `IntakeReceived`. Chosen.**
   The server already holds the pipeline item, Graph access, an idempotency
   ledger and three sibling webhook routes, so this reuses all of it and adds no
   vendor. It leaves the answers in Jotform, which is where the existing code
   comment says they live.
3. **Hold the submission and file it at `Engaged (Accepted)`.** Deferred. It
   needs somewhere to park the payload plus a new stage handler, and it is only
   worth building once a real submission payload exists to test against.

## How it works

- `buildIntakeInviteUrl` gains an optional `pipelineItemId`, prefilled as
  `lead_id`. Absent, the URL is unchanged.
- `POST /webhooks/jotform-intake`, registered only when
  `JOTFORM_INTAKE_WEBHOOK_SECRET` is set. Token in the query string and
  `multipart/form-data` parsing follow `/webhooks/jotform` exactly.
- Match on `lead_id`. Fall back to a lookup by email. No match emails Michael the
  spec's `[NEEDS MANUAL ENTRY]` notice and returns 200, so Jotform does not retry
  forever.
- Set `IntakeReceived` and `IntakeReceivedAt` through the existing
  `pipeline-item-lock`, and append to `pipeline-activity` as the idempotency
  ledger, which makes a duplicate delivery a no-op.
- Record the Jotform submission id in the activity entry, so approach 3 can find
  the submission later without a new Client Pipeline column.

## Left to the builder

- The exact activity `Action` string and whether it reuses an existing one.
- Response codes for a bad token and a malformed body, matching the sibling routes.

## Manual steps, not in this repo

1. Add a hidden field with unique name `lead_id` to form `263405479823060`.
2. Add the webhook URL with its token to that form.
3. **Create the `IntakeReceived` (Yes/No) and `IntakeReceivedAt` (Date and time) columns on the Client Pipeline list.** §4.1 lists them, but they appear nowhere in code or the README, so the live list almost certainly lacks them. Without them every PATCH answers 400.
4. Set `JOTFORM_INTAKE_WEBHOOK_SECRET` in Railway, read back, then a live health check.

A Graph failure other than a 404 returns `failed`, logs at error and alerts Michael with the submission id, so a questionnaire is never lost without a record. Missing columns surface that way rather than silently.

## Amendment, 2026-12-07: no matching by email address

This design, and §5 of `docs/client-pipeline.md` before it, said to fall back to matching on the submitted email address when the hidden `lead_id` is missing or unusable. **That fallback is not built, and the implementation refuses such a submission instead.**

The questionnaire is a public form, so an email address reaching it is not evidence of anything. Anybody who knew a client's address could submit the form as that client and mark their row received, which stops Flow G's nudges and shows Michael a false "intake done". That is the harm signing `lead_id` exists to prevent, so leaving the address path open would have made the signature decorative. A background security review raised it on the first commit.

What changed:

- Only a token whose signature verifies can name a row. A missing, expired or forged token is emailed to Michael for manual entry.
- The email check fails closed: the submitted address must be present and must equal the one the row holds. A row that was sent an invite has an address by construction.
- The email check is not protection against a forwarded link, since the prefilled address travels in the same URL as the token. It catches a submission that does not belong to the row the token names.

The cost is that a submission without a usable token needs Michael to tick the box himself. Nothing is lost: that path already emails him. `docs/client-pipeline.md` §5 still describes the fallback and wants reconciling separately.
