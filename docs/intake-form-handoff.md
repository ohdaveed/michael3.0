# Intake questionnaire (Jotform) — handoff

> **Superseded 2026-12-07.** Form `263358336012049` no longer exists. The questionnaire was rebuilt as `263405479823060` and the Social Security numbers moved to the encrypted form `263405216042042`. See `docs/superpowers/specs/2026-12-07-client-questionnaire-design.md` and the by-hand steps in `docs/jotform-questionnaire-setup.md`, which also carries the receipt-webhook setup. Nothing below is current: it is the old handoff, kept for history, and its remaining plan was carried out against the rebuilt form.

Status as of 2026-12-02. The `webhook-server` intake-invite module is done; the Jotform form is **not**.

## Goal

Finish Jotform form `263358336012049` ("ESTATE PLANNING CLIENT QUESTIONNAIRE", https://form.jotform.com/263358336012049)
so it matches Michael's DOCX (13 sections, I–XIII; omit the "Office Use Only" block). Michael's asks
(2026-11-29 email "Website Development - Client Questionnaire"):

- break the questionnaire into logical, engaging subsections (one major section per page)
- a progress indicator fixed at the top showing the current subsection
- encryption enabled on the form
- a test link he can look at

**Do not email Michael or share a link without checking with David first.**

## Source document

Gmail: search `Website Development - Client Questionnaire`, download `AIClientQuestionnaireLehrLaw.docx`
(use `get_message` then `download_gmail_attachment`).

## Form state (verified from the rendered public page, not from tool messages)

- Intro, section II (Client 1 and 2) and section III (family) exist as real fields.
- Section I: goals checkbox (all 9 options), "Other (please specify)" and "Notes or Special Concerns" now render under heading I.
  A stale duplicate table (id 11) and an intro "Client Name(s)/Matter Type/Date Submitted" table (id 6) are leftovers.
- Children section is two half-built table widgets (ids 56, 57) — rebuild as field groups.
- Sections IV and V: heading plus a table widget (ids 91, 95) and one stray checkbox; no usable fields.
- Sections VI–XIII: missing.
- 8 page breaks render (7 empty at the end of the form).
- SSN fields (ids 17, 40) are plain unmasked text inputs.
- Encryption and the progress bar are off.

## Tool lessons

- Jotform MCP `edit_form` is unreliable: a large request changes nothing ("can't safely complete"); its summaries of
  ordering are not trustworthy. Verify order by reading the public form DOM (`li.form-line` order).
- `fetch` returns questions in creation order, not page order.
- `upload_file` does not render in the Claude Code terminal.
- Builder access needs a logged-in browser. The chrome-devtools browser is not logged in to Jotform.
  Claude in Chrome never connected because `~/.claude/chrome/chrome-native-host` points at a deleted
  binary (`.../versions/2.1.148`); run `/chrome` to regenerate it, then restart Claude Code.
- Do not touch forms 263352708071051, 261987912769074, 261988535446169, 261988062344060.

## Remaining plan

1. Remove stale tables and empty page breaks; rebuild children/assets/liabilities as simple field groups.
2. Add sections IV–XIII in order, with conditional "if yes" follow-ups.
3. One page per section, fixed progress indicator. Decided 2026-12-07: no encryption on this form (it would disable save and continue later); remove the SSN fields (ids 17, 40), which move to a separate encrypted form.
4. Verify by viewing the rendered form, then give David the test link.
5. Match the final field names to the pre-fill parameters in `webhook-server/lib/intake-invite.js` and update its tests.
6. Draft the invite email copy for Michael's approval (read `docs/client-pipeline.md` and `webhook-server/README.md` first).

## Receipt webhook

Moved. The live steps are §5 of `docs/jotform-questionnaire-setup.md`, with
the service's own account in `webhook-server/README.md`.
