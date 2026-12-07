# Client questionnaire and Social Security number form: design

Date: 2026-12-07. Status: draft for David's approval. Copy and legal content need Michael's sign-off before either form goes to a client.

## Why

Clients get the estate planning questionnaire after their consultation. When Michael moves a Client Pipeline item to "Consult Held", `webhook-server` emails them a prefilled link. The form that link was meant for (Jotform `263358336012049`) no longer exists ("Form is missing"). It was also unfinished, and it put Social Security numbers in an unencrypted form.

Decisions already made (2026-12-07):

- The questionnaire stays **unencrypted**, so clients can save their progress and come back. Jotform's encrypted forms can't save and resume.
- Social Security numbers go in a **separate encrypted form**.
- The questionnaire email carries **both links** (option B). The server needs a new setting for the second link.
- Michael's paper questionnaire is the source. It is adapted for the web, not copied. The file is `AIClientQuestionnaireLehrLaw.docx`, attached to his Gmail message "Website Development - Client Questionnaire" (2026-11-29). Wording that must be kept verbatim is quoted in this document, so the builder doesn't need the file.

## Goals

- A client can finish the questionnaire in one or more sittings without help.
- Clients see only the questions that apply to them.
- Michael gets the same information the paper form collected, minus what was dropped below.
- No Social Security number, and no account or policy number, sits in the unencrypted form.

## Non-goals

- Document uploads (statements, deeds, policies). They are handled separately.
- Health care preferences (paper Section IX). Michael has a separate Advance Health Care Directive questionnaire.
- Sending questionnaire answers into SharePoint, Clio or anywhere else. Answers stay in Jotform.
- Changing when the email is sent ("Consult Held") or who approves it.

## Anti-goals

- A form that reads like the paper one, with "write N/A" and fixed empty slots.
- Any claim in the email that isn't true of the built form ("only the questions that apply to you", the time estimate, "save your progress").

## Approaches considered

- **A. Jotform's AI builds the form from Michael's document.** This is the fastest first draft. It copies the paper layout we decided to change, and Jotform's editing tool has silently failed on large edits before.
- **B. Spec first, then build section by section.** _(Chosen by David.)_ This document is the spec. The form is created from it one page at a time, and each page is checked on the live public form.
- **C. Spec, then a person builds it by hand in Jotform's editor.** This gives the most control, but it costs hours, and no logged-in browser is available to Claude.

## Form 1: Estate planning questionnaire

**Settings**

- Title: "Lehr Law Estate Planning Questionnaire".
- Classic layout (not Cards): one section per page with page titles, and the Progress Bar widget, which only works in Classic. Pages that don't apply are skipped with "Skip to page" conditions. Fields on skipped pages are left out of the submission.
- Save and Continue Later: **on**. Encryption: **off**. Clients have to click Save (there's no autosave), choose "Skip Create an Account", and get the draft link by email. Jotform deletes drafts not submitted within 2 months. The welcome page says both. Michael can see unfinished drafts under Tables → Incomplete Submissions. Jotform sends no reminders, so he follows up himself.
- No Social Security number fields, no file uploads, no account or policy numbers.
- New-submission notification to Michael's email, sent from Jotform's default sender. A lehr-law.com From address would need Jotform's SMTP setup, or DMARC may quarantine it once it tightens (issue #88).
- Autoresponder to the client: thank-you text plus Jotform's edit link, so they can correct their answers. It contains **no answers**, because the form isn't encrypted and email isn't a safe place for them.
- Form Accessibility setting on (WCAG 2.1 AA check). Anything it flags is fixed or noted.
- The Thank You page reads: "Thank you. Michael will review your answers and be in touch."
- **Prefill.** These unique field names must match `PREFILL_PARAMS` in `webhook-server/lib/intake-invite.js`:
  - Client 1 full legal name: a full-name field, unique name `fulllegal` (receives `fulllegal[first]`, `fulllegal[last]`);
  - Client 1 email: `emailaddress`;
  - Client 1 cell phone: a phone field, unique name `cellphone`, with **Input Mask on** (`(###) ###-####`). Only masked phone fields take `cellphone[full]`. Unmasked ones split into `[area]` and `[phone]`.
- Conditions are written as _[show if …]_. Lists marked _(list)_ use Jotform's Configurable List: one default row, no row limit, and rows added with "add another".
- **Jotform limits that shaped this design** (research of 2026-12-07, from Jotform's help pages and staff answers):
  - Conditions can't read a value inside a list row, and nothing inside a row can be shown or hidden. Every condition therefore reads a top-level question, and every column in a list row is always visible.
  - A list column can't be summed on the form, so there's no total of assets.
  - Lists are stored as one text block in Tables and exports. Michael reads them in the submission view or a Grid Listing report.

**Page 1. Welcome.** Text only:

- what the questionnaire covers;
- that only questions that apply will appear;
- that approximate figures are fine;
- that progress can be saved;
- not to enter Social Security numbers here (they go in the separate encrypted form).

**Page 2. Your goals.** A checkbox list. These answers drive later conditions:

- provide for spouse/partner and children;
- avoid probate;
- minimize estate taxes;
- protect assets from creditors;
- plan for incapacity;
- provide for a family member with special needs;
- charitable giving;
- business succession;
- provide for pets;
- other (text).

Then a "Notes or special concerns" text box.

**Page 3. About you (Client 1)**

- Basics:
  - full legal name _(prefill)_;
  - preferred name;
  - date of birth;
  - place of birth (city/state/country);
  - citizenship.
- Contact:
  - home address;
  - county of residence;
  - cell phone _(prefill)_;
  - other phone;
  - email _(prefill)_.
- Work:
  - occupation;
  - employer.
- Marital status: single, married, registered domestic partner, divorced, widowed, separated.
  - [show if married or registered domestic partner]:
    - date and place of marriage or registration;
    - prenuptial or postnuptial agreement (yes/no);
    - "Is your spouse/partner planning with you?" (yes/no).
- Prior marriage or domestic partnership (yes/no).
  - [show if yes]: former spouse/partner's name, date of marriage, and date and method of ending it.

**Page 4. Your spouse or partner (Client 2).** [show if planning together = yes]

- Basics: full legal name, preferred name, date of birth, place of birth, citizenship.
- "Same address as you?" (yes/no). [show if no]: address and county.
- Contact: cell phone, email.
- Work: occupation, employer.
- Prior marriage or partnership (yes/no). [show if yes]: details.

**Page 5. Family**

- Children (yes/no). [show if yes] _(list)_, one row per child:
  - full legal name;
  - date of birth;
  - relationship (biological, adopted, stepchild);
  - parent(s): Client 1, Client 2, both, other;
  - city and state.
- [show if children = yes] "Are any of your children under 18?" (yes/no). This drives the guardian questions.
- [show if children = yes] "Does any child have special needs?" (yes/no). This drives the special needs section.
- Grandchildren (yes/no). [show if yes] _(list)_: name, date of birth.
- Parents, for each client [Client 2 rows only if Client 2 shown]: mother and father, each with name, living (yes/no), and date of death if not.
- Siblings _(list)_ for each client: name.
- Other dependents you support (yes/no). [show if yes]: describe.
- "Do either of you have children from a prior relationship?" (yes/no). Blended family [show if yes, or either client had a prior marriage]: "Any concerns about providing for children from different relationships?" (text). This replaces paper Section X.C.

**Page 6. Existing estate planning documents**

- Which do you have? A checkbox list:
  - will;
  - trust;
  - Advance Health Care Directive or health care power of attorney;
  - durable power of attorney for finances;
  - HIPAA authorization;
  - other (text).
- [show if any]:
  - "When were they signed? (approximate)" (text);
  - preferred next step: revoke and replace all, amend existing, decide after review.

**Page 7. Assets (approximate values)**

- Real property _(list)_: address, approximate value, mortgage balance, and how title is held (Client 1, Client 2, joint, community property, separate property, trust, other).
- Bank and investment accounts _(list)_: institution, type, approximate value, owner, and whether a beneficiary is named.
- Retirement accounts _(list)_: institution, type, approximate value, owner, and primary and contingent beneficiaries.
- Life insurance _(list)_: company, death benefit, cash value, owner, insured, and beneficiaries.
- Business interests [show if business succession goal, or "Do you own a business?" = yes] _(list)_: name, entity type, ownership %, and whether there is a buy-sell or operating agreement.
- Vehicles and valuable personal property _(list)_: description, approximate value.
- Digital and other assets: text.
- No asset total, since list columns can't be summed. Michael totals the figures himself.

**Page 8. Liabilities.** Each item is an approximate amount:

- mortgages not listed above;
- home equity loans;
- credit cards;
- auto loans;
- student loans;
- business loans;
- personal loans;
- taxes owed;
- other.

Below them, calculated with the Form Calculation widget: total liabilities. There's no net worth, because there's no asset total.

**Page 9. Who receives your estate**

- Primary plan: all to surviving spouse/partner; to children equally; other (describe).
- [show if children = yes] When should children receive their share? One of:
  - outright at an age (18, 21, 25, 30, other);
  - in stages (text: percentages and ages);
  - held in trust until an age, with trustee discretion for health, education, maintenance and support.
- Contingent beneficiaries: to their children per stirpes; to surviving beneficiaries equally; other (describe).
- Specific gifts (yes/no). [show if yes] _(list)_: item or amount, recipient.
- Charitable gifts [show if charitable giving goal, or yes/no = yes] _(list)_: charity, amount or percentage.
- Disinheritance (yes/no). [show if yes]: explain. Keep Michael's note: "California law provides certain protections for spouses and registered domestic partners."

**Page 10. People you trust with roles.** For each role, ask **name and relationship only**. A list at the end collects contact details once per person (item 7 of the review).

- Executor: first and second choice.
- Initial trustee(s): Client 1, Client 2, both, other.
- Successor trustee: first and second choice. Then: serve alone, serve with a co-trustee (name), or be followed by a professional trustee.
- [show if any children under 18 = yes] Guardian of the person: first and second choice. Guardian of the estate: same as guardian of the person, or a different person (name, relationship).
- Financial power of attorney agent: first and second choice. Effective: immediately, or on incapacity.
- Health care agent: first, second and optional third choice. _Open question 1._
- Contact details _(list)_, one row per person named above: name, address, phone, email. Jotform can't build these rows from the names entered earlier, so the client types each name again. The help text says "one row for each person you named on this page, listed once even if they have several roles".

**Page 11. Special situations.** Each topic has a yes/no that reveals its details. Topics already covered by the goals page are shown from those answers instead of being asked again.

- Special needs [show if special-needs goal, or any child with special needs = yes]:
  - name;
  - relationship;
  - benefits received (SSI, Medi-Cal, etc.);
  - special needs trust: yes, no, or discuss with Michael.
- Pets [show if pets goal]: type and name(s), proposed caretaker, amount to set aside.
- Taxes:
  - concerns about estate taxes (yes/no/unsure);
  - want to discuss strategies (yes/no);
  - large gifts: "Have you ever given one person more than the annual gift tax exclusion in a single year (for 2026, $19,000), or filed a federal gift tax return (Form 709)?" (yes/no). [show if yes]: describe. _Open question 2._
- Privacy: is privacy about your estate a concern (yes/no). The paper's probate question is dropped, because it's on the goals page.
- Real property outside California (yes/no). [show if yes]: states.
- Assets outside the U.S. (yes/no) and beneficiaries who aren't U.S. citizens or residents (yes/no). [show if yes]: describe.
- Firearms (yes/no). [show if yes]: how and to whom they should be transferred.
- Family relationships or conflicts Michael should know about: text.
- Other wishes or instructions: text.

**Page 12. Your advisors** _(list)_: role (CPA, financial advisor, insurance agent, other attorney), name, firm, phone, email. For "other attorney", also the area of practice.

**Page 13. Anything else?** Text.

**Page 14. Review and confirm**

- Michael's certification text, verbatim: "I/We certify that the information provided in this questionnaire is true, complete, and accurate to the best of my/our knowledge. I/We understand that this information will be used to prepare estate planning documents and that any inaccuracies may affect the validity or effectiveness of those documents."
- Client 1 types their full name (required).
- Client 2 types their full name [show if Client 2 shown] (required).
- A required checkbox: "I confirm this information is true and complete to the best of my knowledge."

**Dropped from the paper form**

- Social Security numbers (they move to Form 2).
- Section IX, health care preferences.
- The document checklist and "please provide a copy".
- Office Use Only.
- The Client Name(s)/Matter Type/Date Submitted box.
- "How did you hear about our firm?"
- "Write N/A", "attach a separate sheet" and "return by a secure method".
- Work phones.
- Policy numbers.
- The repeated probate, special-needs and blended-family questions.

## Form 2: Social Security numbers (encrypted)

- Title: "Lehr Law: Social Security Numbers".
- Fields:
  - an intro line: "This form is encrypted. Only Michael can read your answers.";
  - Client 1 full name (`fulllegal`, prefilled);
  - Client 1 email (`emailaddress`, prefilled, so Michael can match the submission);
  - Client 1 Social Security number (masked `###-##-####`, required);
  - "Is your spouse or partner planning with you?" (yes/no). [show if yes]: Client 2 full name, Client 2 Social Security number.
- Children's numbers: not collected unless Michael asks for them. _Open question 3._
- Settings:
  - encryption **on**. **Michael turns it on himself, logged in to the account that owns the form**, and stores the access code in his own password manager. Only someone with the code can read submissions. Jotform can't recover a lost code, and changing it doesn't unlock earlier submissions;
  - Save and Continue Later isn't available on encrypted forms, which suits a form this short;
  - Jotform permits Social Security numbers on any plan when the form uses SSL and encryption. HIPAA mode is not used: it needs a Gold or Enterprise plan with a BAA, and it disables edit links;
  - new-submission notification to Michael (Jotform sends it without the answers);
  - no autoresponder, no integrations.
- Using the same unique names as Form 1 lets the server prefill both links with the same code.

## Server change (`webhook-server`)

- **Base.** The change starts from PR #199's version of `lib/intake-invite.js`, so #199 merges first. The fallback sentence below is #199's wording.
- **Where it runs.** `webhook-server` is deployed on Railway: the repo's `CLAUDE.md` says so, and deploys were verified there on 2026-12-07. The repo file takes precedence over the global note that says Railway is retired. `INTAKE_FORM_URL` moves to the new questionnaire's link and `INTAKE_SSN_FORM_URL` is added there. Each is set only with David's confirmation, read back, and followed by a live health check.
- **Wiring.** `intakeInvite` in `server.js` becomes `{ enabled, formUrl, ssnFormUrl }`, and `stage-engine.js` passes `ssnUrl` into the email. There's no separate switch for the Social Security link: leaving `INTAKE_SSN_FORM_URL` unset already gives the fallback sentence.
- **New optional setting `INTAKE_SSN_FORM_URL`.** Add it to `.env.example` and the README, and report it in the startup log as `ssnForm: <bool>`.
- **`buildIntakeInviteEmail` takes an optional `ssnUrl`.** The caller builds it with `buildIntakeInviteUrl(INTAKE_SSN_FORM_URL, client)`, the same prefill.
  - With it, the Social Security sentence becomes: "Please do not send Social Security numbers by email. Enter them in this separate encrypted form instead:", followed by the link (a second button in HTML).
  - Without it, the current sentence stays: "Michael will ask for them separately, through an encrypted form."
- **The prefilled link carries the client's name and email.** Like the questionnaire link, it goes only into the email to that client and is never logged.
- **Time estimate.** "It takes about 20-30 minutes" is updated after timing a real run-through of the built form.
- **Tests.** The email has both links when `ssnUrl` is set and the fallback sentence when it isn't. The links are escaped in HTML.
- **Branching.** This lands after PR #199 merges, because both change `lib/intake-invite.js`.

## Left to the builder

- Page titles and field help text.
- **Which steps the Jotform tools can do.** It isn't known whether Jotform's editing tool can set unique names, input masks, conditions, Configurable List columns, the Progress Bar widget or Skip to page. The plan starts with a throwaway test form to find out. That form is deleted afterwards. Whatever the tool can't do becomes an exact click list for David, so the plan is either "the tool builds, David patches settings" or "David follows a click list for the logic".

## Tool capability findings (Task 1, 2026-12-07)

Tested on a throwaway form (`263405717383056`). Each item was checked on the live public form, not from the tool's reply. The tool reported success for every item, including the ones that didn't change.

| Capability                               | Result                                                                                       | Who does it                                       |
| ---------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Fields, page breaks, headings, help text | Appeared live in the right order                                                             | Tool                                              |
| Configurable List widget                 | Appeared live in the right place. Columns are set inside the widget and need a by-hand check | Tool, then a check                                |
| Phone input mask `(###) ###-####`        | New phone fields are masked by default (`[full]`)                                            | Default                                           |
| Save and Continue Later                  | Save buttons appeared live                                                                   | Tool                                              |
| Unique field names (prefill)             | **Unchanged**. The generated names (`q2_fullname0`) still prefill, and `fulllegal` doesn't   | By hand                                           |
| Show/hide conditions and Skip to page    | **None reached the form**                                                                    | By hand                                           |
| Progress Bar widget                      | **Not added**                                                                                | By hand                                           |
| Form Calculation total                   | **Not added**                                                                                | By hand                                           |
| Autoresponder                            | A **default autoresponder already exists** on new forms. The tool didn't change it           | By hand: check its content and remove any answers |

So the plan is "the tool builds the pages and fields, and David sets names, conditions, the progress bar, totals and emails from a click list".

- Each page is checked on the live public form (`form.jotform.com/<id>`) for its questions, order and conditions. Jotform's own summaries of an edit are not trusted.
- Prefill: open each form with `?fulllegal[first]=Test&fulllegal[last]=Client&emailaddress=test@example.com&cellphone[full]=4155550100` and confirm the fields are filled.
- Prefill is also tested on the encrypted form, and the `###-##-####` mask with encryption on. Neither is documented by Jotform.
- A full test submission of each form, timed. The test submissions are deleted afterwards.
- Michael reviews both forms before `INTAKE_INVITE_ENABLED` is turned on.

## Open questions

1. **Health care agent.** Paper Section VIII.E names health care agents. With Section IX dropped, should the agent nomination also move to the separate health care questionnaire? (Default: keep it here.)
2. **Gift question wording** (statement of law, for Michael): the wording on page 11.
3. **Children's Social Security numbers** (for Michael): needed or not. (Default: not collected.)
4. **Which Jotform account owns the forms.** It has to be an account Michael logs in to, because he turns on encryption for Form 2 and holds its code. (Default: the account that holds the live contact form, `261987912769074`.)
