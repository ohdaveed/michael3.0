# Client questionnaire and Social Security number form: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two Jotform forms (the questionnaire and an encrypted Social Security number form), plus a `webhook-server` setting that puts the second form's link in the questionnaire email.

**Architecture:** The forms are built with the Jotform MCP tools (`create_form`, `edit_form`, `fetch`) in the account that holds contact form `261987912769074`. They are checked on the live public form, never by the tool's own summary. What the tools can't set becomes a click list for David or Michael. The server change is a small TDD change to `lib/intake-invite.js`, `lib/stage-engine.js` and `server.js`.

**Tech Stack:** Jotform (Classic layout, Configurable List, Form Calculation, Progress Bar widgets); Node 22 CommonJS; `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-07-client-questionnaire-design.md` (approved 2026-12-07 with the defaults: keep the health care agent, children's Social Security numbers not collected, forms in the account that holds `261987912769074`).

## Global Constraints

- Never touch Jotform forms `263352708071051`, `261987912769074`, `261988535446169` or `261988062344060`.
- The questionnaire is **unencrypted** and has **no** Social Security number, account number, policy number or file-upload field.
- Unique names: `fulllegal` (full name), `emailaddress` (email), and `cellphone` (phone with Input Mask `(###) ###-####`). They are the same on both forms.
- Michael turns on encryption for Form 2 himself. Nobody else does, and the access code never passes through Claude or the repo.
- Client copy has no em dashes, sentences are 25 words or fewer, and no fact is invented. Michael signs off all client copy and statements of law.
- Any client data entered while testing uses obviously fake values (`Test Client`, `test@example.com`, `4155550100`, SSN `000-00-0000`). Test submissions are deleted.
- Jotform MCP edits are kept small, one page at a time. Large requests have silently changed nothing before.
- Server: the prefilled links are never logged, and everything interpolated into HTML goes through `escapeHtml`.

## Review Focus

- **The SSN link set without the questionnaire link.** `INTAKE_SSN_FORM_URL` set while `INTAKE_FORM_URL` is empty must still send nothing, because `inviteActive` stays false. _(Test in Task 6.)_
- **A client with no phone or last name.** The SSN link is built with the same prefill as the questionnaire link, and missing values are left out of the URL, not sent as `undefined`. _(Test in Task 6.)_
- **A link with `&` in its query string.** The SSN link is escaped in the HTML `href`. _(Test in Task 6.)_
- **A client who opens the questionnaire and saves halfway.** "Save and Continue Later" must work from the emailed link without a Jotform account. _(Checked live in Task 5.)_
- **Prefill with the field skipped by a condition.** Client 1's name, email and phone are on page 3, which no condition hides. _(Checked live in Task 5.)_

---

### Task 1: Find out what the Jotform tools can set (throwaway form)

**Files:**

- Modify: `docs/superpowers/specs/2026-12-07-client-questionnaire-design.md` (add a "Tool capability findings" section)

**Interfaces:**

- Produces: a table of capability → `tool` / `by hand`, which Tasks 2 to 5 read to split each step between the tool and the click list.

- [ ] **Step 1:** `create_form`: title "TEST capability check (delete me)", a full-name field, an email field, a phone field and a yes/no question, plus one page break.
- [ ] **Step 2:** With `edit_form`, one small request each, try to set:
  1. the unique names `fulllegal`, `emailaddress` and `cellphone`;
  2. the phone input mask `(###) ###-####`;
  3. a Configurable List with three columns;
  4. a show/hide condition on the yes/no question;
  5. a Skip to page condition;
  6. the Progress Bar widget;
  7. Save and Continue Later;
  8. an autoresponder with the edit link;
  9. a Form Calculation that sums two number fields.
- [ ] **Step 3:** Verify each item on the live form, not from the tool's reply:
  - `curl -sL https://form.jotform.com/<id>`, and grep for `name="q[0-9]+_fulllegal`, `data-masked`, `form-matrix`/`configurable`, page-break markers, and the progress bar.
  - Open `https://form.jotform.com/<id>?fulllegal[first]=Test&fulllegal[last]=Client&emailaddress=test@example.com&cellphone[full]=4155550100` in Playwright and read back the field values.
  - Expected: each item is marked `tool` (present live) or `by hand`.
- [ ] **Step 4:** Ask David before deleting anything, then delete the test form (`delete_asset`) and confirm its public URL shows "Form is missing".
- [ ] **Step 5:** Write the findings table into the spec and commit: `docs(spec): record what Jotform's tools can set`.

### Task 2: Build Form 2, Social Security numbers

**Interfaces:**

- Consumes: the Task 1 findings.
- Produces: `SSN_FORM_ID` and `https://form.jotform.com/<SSN_FORM_ID>`, recorded in PLAN.md.

- [ ] **Step 1:** `create_form` with the spec's Form 2 fields and wording:
  - the intro line;
  - Client 1 name and email;
  - a Client 1 SSN text field with mask `###-##-####`, required;
  - the "planning with you" yes/no, with Client 2 name and SSN shown on yes;
  - no children's numbers.
- [ ] **Step 2:** Apply the unique names, mask and condition (tool or click list, per Task 1).
- [ ] **Step 3:** Verify live:
  - the fields and their order on the public page;
  - the prefill URL fills the name and email (Playwright read-back).
- [ ] **Step 4:** Add a "Michael: turn on encryption" item to the click list. It covers:
  - Settings → Encrypt Form Data, logged in as himself;
  - storing the code in his own password manager;
  - then submitting the test values with `000-00-0000`, confirming the mask still works, and deleting that submission.
- [ ] **Step 5:** Record the form ID in PLAN.md and commit.

### Task 3: Build Form 1, pages 1 to 7

**Interfaces:**

- Consumes: the Task 1 findings.
- Produces: `QUESTIONNAIRE_FORM_ID`, recorded in PLAN.md.

- [ ] **Step 1:** `create_form`:
  - title "Lehr Law Estate Planning Questionnaire", Classic layout;
  - pages 1 (welcome, including the save-and-continue and two-month notes) and 2 (goals), exactly as in the spec.
- [ ] **Step 2:** Add one page per `edit_form` call: 3 (Client 1, with the prefill fields), 4 (Client 2), 5 (family, including the three yes/no driver questions), 6 (existing documents) and 7 (assets, as Configurable Lists with the spec's columns).
- [ ] **Step 3:** After each page, verify the page's questions and order live, and record any gap in PLAN.md before moving on.
- [ ] **Step 4:** Commit the PLAN.md progress.

### Task 4: Build Form 1, pages 8 to 14, and the logic

- [ ] **Step 1:** One `edit_form` call per page:
  - 8: liabilities, with the Form Calculation total;
  - 9: distribution;
  - 10: roles, plus the contact list and its help text from the spec;
  - 11: special situations, with the gift wording verbatim from the spec;
  - 12: advisors;
  - 13: anything else;
  - 14: certification verbatim, typed names, and the required checkbox.
- [ ] **Step 2:** Apply every _[show if …]_ and Skip to page from the spec, using the tool or adding to the click list.
- [ ] **Step 3:** Apply the settings: Progress Bar, Save and Continue Later, the notification to Michael, the autoresponder (thank-you text plus edit link, no answers), the Accessibility check, and the Thank You text.
- [ ] **Step 4:** Verify live:
  - pages 8 to 14 match the spec;
  - the Accessibility check is clean, or its flags are listed.
- [ ] **Step 5:** Commit the PLAN.md progress, plus the final click list as `docs/jotform-questionnaire-setup.md`.

### Task 5: Run both forms end to end

- [ ] **Step 1:** Prefill check on the questionnaire. Open it with the Task 1 query string (`cellphone[full]` included) and confirm all three fields are filled.
- [ ] **Step 2:** Logic walk-through in Playwright, as two personas:
  - single, no children: Client 2, family details, the guardian questions and the special-needs section are not shown;
  - married with a child under 18 and a child with special needs: all of those are shown.
- [ ] **Step 3:** Save and Continue Later from the prefilled link: save on page 5, choose "Skip Create an Account", reopen the draft link and confirm the answers are still there.
- [ ] **Step 4:** A timed full submission with fake data. Record the minutes in PLAN.md; they set the email's time estimate.
- [ ] **Step 5:** Ask David, then delete the test submissions and drafts.

### Task 6: Server: put the SSN form link in the questionnaire email

Starts only after PR #199 is merged into `main`. Merge `main` into this branch first.

**Files:**

- Modify: `webhook-server/lib/intake-invite.js`, `webhook-server/lib/stage-engine.js`, `webhook-server/server.js`, `webhook-server/.env.example`, `webhook-server/README.md`
- Test: `webhook-server/lib/intake-invite.test.js`, `webhook-server/lib/stage-engine.test.js`

**Interfaces:**

- Produces: `buildIntakeInviteEmail({ firstName, intakeUrl, ssnUrl? }) → { subject, text, html }`; `createStageEngine({ ..., intakeInvite: { enabled, formUrl, ssnFormUrl? } })`.

- [ ] **Step 1: Write the failing tests** in `intake-invite.test.js`:

```js
test("with ssnUrl the email links the encrypted form", () => {
  const ssnUrl =
    "https://form.jotform.com/999?fulllegal[first]=Jane&emailaddress=a%40b.com";
  const { text, html } = buildIntakeInviteEmail({
    firstName: "Jane",
    intakeUrl: "https://form.jotform.com/1",
    ssnUrl,
  });
  assert.ok(text.includes(ssnUrl));
  assert.ok(
    text
      .replace(/\s+/g, " ")
      .includes("Enter them in this separate encrypted form instead:"),
  );
  assert.ok(html.includes(escapeHtml(ssnUrl)));
  assert.ok(!text.includes("Michael will ask for them separately"));
});
test("without ssnUrl the email keeps the fallback sentence", () => {
  const { text } = buildIntakeInviteEmail({
    firstName: "Jane",
    intakeUrl: "https://form.jotform.com/1",
  });
  assert.ok(
    text
      .replace(/\s+/g, " ")
      .includes(
        "Michael will ask for them separately, through an encrypted form.",
      ),
  );
});
```

In `stage-engine.test.js`:

- with `intakeInvite: { enabled: true, formUrl: F, ssnFormUrl: S }`, the sent email contains a link starting with `S` and carrying the client's prefill;
- with `ssnFormUrl` set but `formUrl: ""`, no email is sent;
- a client with no phone gets an SSN link without `cellphone`.
- [ ] **Step 2:** Run `cd webhook-server && node --test lib/intake-invite.test.js lib/stage-engine.test.js`. Expected: the new tests fail.
- [ ] **Step 3: Implement.**
  - `buildIntakeInviteEmail` takes optional `ssnUrl`. The text adds "Please do not send Social Security numbers by email. Enter them in this separate encrypted form instead:" followed by the URL. The HTML adds a second link block with the label "Enter Social Security numbers (encrypted form)".
  - `stage-engine.js` builds `ssnUrl = intakeInvite.ssnFormUrl ? buildIntakeInviteUrl(intakeInvite.ssnFormUrl, sameClient) : undefined`.
  - `server.js` reads `INTAKE_SSN_FORM_URL`, passes `ssnFormUrl`, and logs `ssnForm: Boolean(INTAKE_SSN_FORM_URL)` in the `listening` log.
  - Add `INTAKE_INVITE_ENABLED`, `INTAKE_FORM_URL` and `INTAKE_SSN_FORM_URL` to `.env.example` and the README settings table.
- [ ] **Step 4:** Run `npm test` (all pass) and `npx eslint webhook-server` from the repo root (clean).
- [ ] **Step 5:** Commit `feat(webhook-server): link the encrypted SSN form in the questionnaire email`.

### Task 7: Copy, review doc and hand-off

- [ ] **Step 1:** Update the questionnaire email's time estimate to the minutes from Task 5 Step 4. Update its test and the review doc's email 2.
- [ ] **Step 2:** Add questions to `docs/michael-email-copy-review.md`:
  - the gift question wording;
  - children's Social Security numbers;
  - keeping the health care agent;
  - the new SSN-link sentence;
  - the autoresponder text.
- [ ] **Step 3:** Update `docs/intake-form-handoff.md` and launch plan Task 5 with the new form IDs. Mark the old `263358336012049` as gone.
- [ ] **Step 4:** Run `npm test` and `npm run check`, push, open the PR, and watch CI.
- [ ] **Step 5:** Ask before merging, because it redeploys Railway. Railway settings (`INTAKE_FORM_URL`, `INTAKE_SSN_FORM_URL`) are set only after David confirms, each one read back, and followed by a health check. `INTAKE_INVITE_ENABLED` stays off until Michael signs off.
