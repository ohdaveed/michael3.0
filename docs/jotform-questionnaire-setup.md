# Jotform setup steps done by hand

Jotform's editing tool builds pages and fields, but these settings did not reach the live forms when it tried (see the spec's "Tool capability findings"). Do each step in the Jotform builder, then check it on the public form.

## Form 2: Lehr Law: Social Security Numbers

Form: [builder](https://www.jotform.com/build/263405216042042) · [public](https://form.jotform.com/263405216042042)

David:

1. **Add the two number fields.** Jotform's AI refused to create them. After "Your email", add a Short Text field "Your Social Security number": required, Input Mask `###-##-####`. After "Spouse or partner's full legal name", add a Short Text field "Spouse or partner's Social Security number", Input Mask `###-##-####`.
2. **Unique names.** "Your full legal name" → `fulllegal`. "Your email" → `emailaddress`. (Field → Advanced → Field Details → Unique Name.)
3. **Condition.** Settings → Conditions → Show/Hide: show "Spouse or partner's full legal name" and "Spouse or partner's Social Security number" when "Is your spouse or partner planning with you?" is Yes.
4. **Emails.** Settings → Emails: delete any autoresponder. Keep the notification to Michael, and make sure it does not include the answers.

Michael, logged in as himself:

5. **Encrypt.** Settings → Form Settings → Encrypt Form Data. Choose the access code and keep it in your own password manager. A lost code can't be recovered.
6. **Check prefill still works once encrypted.** Jotform does not document it. Open `https://form.jotform.com/263405216042042?fulllegal[first]=Test&fulllegal[last]=Client&emailaddress=test@example.com` and check the name and email are filled. If they are not, tell David: the email then needs to say "enter your name and email".
7. **Test.** Submit once with the name "Test Client", email `test@example.com` and the number `000-00-0000`. Check the mask accepted it and that the submission opens with your code. Then delete that submission.

## Form 1: Lehr Law Estate Planning Questionnaire

Form: [builder](https://www.jotform.com/build/263405479823060) · [public](https://form.jotform.com/263405479823060)

> **Not the form clients get (2026-12-09, #242).** Production's `INTAKE_FORM_URL` points to **`263411472337050`** ("100-Field Draft", 97 questions, 24 conditions, client autoresponder added 2026-12-09). `263405479823060` has 144 elements, over the plan's 100-element limit, so it is not used. The steps below were written for `263405479823060`; the same unique names (`fulllegal`, `emailaddress`, `cellphone`, `lead_id`) apply to `263411472337050`. Do not disable `263411472337050`.

All 14 pages and their fields are built, in the spec's order. Save and Continue Later is on. Everything below is by hand.

### 1. Unique names (prefill and the receipt webhook depend on these)

Field → Advanced → Field Details → Unique Name:

| Field (page 3)  | Now         | Change to      |
| --------------- | ----------- | -------------- |
| Full legal name | `fullLegal` | `fulllegal`    |
| Email           | `email`     | `emailaddress` |
| Cell phone      | `cellPhone` | `cellphone`    |

Then open `https://form.jotform.com/263405479823060?fulllegal[first]=Test&fulllegal[last]=Client&emailaddress=test@example.com&cellphone[full]=4155550100` and check all three fields are filled.

`emailaddress` does more than prefill. It is the key the receipt webhook
reads for its email check (`webhook-server/lib/jotform.js`), so leaving the
field as `email` makes every submission fail that check and reach Michael as
a manual entry, even when its token is valid.

### 2. Skip a page

Settings → Conditions → Skip To / Hide a Page: skip the page "Your spouse or partner" unless "Is your spouse or partner planning with you?" is Yes.

### 3. Show/hide conditions

Settings → Conditions → Show/Hide Field. "Show B if A" means B is hidden otherwise.

| Page | Show                                                                                                              | If                                                                                                                |
| ---- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 3    | "Date and place of marriage or registration", the prenup question, "Is your spouse or partner planning with you?" | Marital status is Married **or** Registered domestic partner                                                      |
| 3    | "Former spouse or partner's name…"                                                                                | "Have you been married or in a registered domestic partnership before?" is Yes                                    |
| 4    | "Spouse or partner's home address" and county                                                                     | "Same home address as you?" is No                                                                                 |
| 4    | "Their former spouse or partner's name…"                                                                          | the spouse's prior-marriage question is Yes                                                                       |
| 5    | "Your children", "under 18?", "special needs?", "children from a prior relationship?"                             | "Do you have children?" is Yes                                                                                    |
| 5    | "Your grandchildren"                                                                                              | "Do you have grandchildren?" is Yes                                                                               |
| 5    | "Describe the other dependents you support"                                                                       | "Do you support any other dependents?" is Yes                                                                     |
| 5    | "Any concerns about providing for children from different relationships?"                                         | "children from a prior relationship?" is Yes **or** either prior-marriage question is Yes                         |
| 6    | "When were they signed?" and "What would you like to do with them?"                                               | the documents checklist is filled **and** does not contain "None of these"                                        |
| 7    | "Business interests"                                                                                              | goals contain "Business succession" **or** "Do you own a business?" is Yes                                        |
| 9    | "When should your children receive their share?"                                                                  | "Do you have children?" is Yes                                                                                    |
| 9    | "At what age?"                                                                                                    | the previous answer is "Outright at a set age" **or** "Held in trust until a set age…"                            |
| 9    | "If in stages: what percentages, at what ages?"                                                                   | the previous answer is "In stages"                                                                                |
| 9    | "Specific gifts"                                                                                                  | "Do you want to leave specific gifts…?" is Yes                                                                    |
| 9    | "Charitable gifts"                                                                                                | goals contain "Charitable giving" **or** "Do you want to leave gifts to charity?" is Yes                          |
| 9    | "Please explain"                                                                                                  | "Do you want to leave anyone out…?" is Yes                                                                        |
| 10   | both guardian questions and "Who should manage your minor children's money?"                                      | "Are any of your children under 18?" is Yes                                                                       |
| 10   | "Co-trustee's name, if any"                                                                                       | "How should the successor trustee serve?" is "With a co-trustee"                                                  |
| 11   | the three special-needs questions                                                                                 | goals contain "Provide for a family member with special needs" **or** "Does any child have special needs?" is Yes |
| 11   | "Pets: type and names…"                                                                                           | goals contain "Provide for pets"                                                                                  |
| 11   | "Describe those gifts"                                                                                            | the gift tax question is Yes                                                                                      |
| 11   | "Which states?"                                                                                                   | "Do you own real estate outside California?" is Yes                                                               |
| 11   | "Describe the assets or beneficiaries outside the U.S."                                                           | either outside-the-U.S. question is Yes                                                                           |
| 11   | "How and to whom should the firearms be transferred?"                                                             | "Do you own firearms?" is Yes                                                                                     |
| 14   | "Spouse or partner: type your full name" (also make it **required**)                                              | "Is your spouse or partner planning with you?" is Yes                                                             |

### 4. Widgets and settings

- **Progress Bar** widget at the top of page 1 (Add Element → Widgets → "Progress Bar").
- **Total debts** on page 8: add a Form Calculation widget after "Other debts" that adds the nine debt fields.
- **List columns**: open each Configurable List and check its columns match the spec (pages 5, 7, 9, 10, 12).
- **Notification** (Settings → Emails): sends to Michael's address from Jotform's default sender.
- **Autoresponder**: Jotform adds one by default. Edit it to say "Thank you. Michael will go over your answers with you before he starts drafting. If you need to correct something, use this link:" followed by the Edit Link field, and **remove every answer** from it. It gives no review time, on purpose (decided 2026-12-19), and matches the invite email in `webhook-server/lib/intake-invite.js`. The live form `263411472337050` has had this wording since 2027-01-01. The receipts on the consultation request form (`261987912769074`) and the optional pre-consultation questionnaire (`263420162488053`) were rewritten the same day for the same reason: no Jotform receipt repeats a client's answers. The request form's receipt states the reply time by hand, so edit it if `public/js/reply-time.js` changes.
- **Thank You page**: check it reads "Thank you. Michael will review your answers and be in touch."
- **Accessibility** (Settings → Form Settings → Show More Options → Form Accessibility): turn on, then fix or note what it flags.

### 5. Receipt webhook

`webhook-server` marks the Client Pipeline row when a questionnaire arrives
(`POST /webhooks/jotform-intake`; `webhook-server/README.md` has the detail).
None of this is done yet, so for now every submission reaches Michael as a
manual-entry email instead.

David:

1. **Hidden field `lead_id`.** Add a hidden field to this form with unique
   name `lead_id`. The invite link fills it with a signed token. That token
   is the only thing that identifies a row, because there is deliberately no
   matching by email address, so without this field no submission is ever
   matched.
2. **Webhook.** Settings → Integrations → Webhooks: the URL and token from
   `webhook-server/README.md`.
3. **SharePoint columns.** Create `IntakeReceived` (Yes/No) and
   `IntakeReceivedAt` (Date and time) on the Client Pipeline list.
   `docs/client-pipeline.md` §4.1 lists them, but they have never been
   created, and without them every write fails with a 400.
4. **Railway variables.** Set **both** `INTAKE_FORM_URL` (this form's public
   link) and `JOTFORM_INTAKE_WEBHOOK_SECRET`. The route registers only when
   both are present: `server.js` gates it on `intakeSecret && intakeFormId`,
   and derives the form id from `INTAKE_FORM_URL`. Setting the secret alone
   leaves Jotform's calls 404ing. Set the secret no later than
   `INTAKE_INVITE_ENABLED`, since an invite sent before it exists carries no
   `lead_id`.

**Checking it.** `GET /` returns only `{ok, service, ts}` and says nothing
about this route. The startup log's `intakeWebhook` flag does: it reports
whether the route was registered, so `false` there means one of the two
variables is missing. A `true` only means the route exists, not that a
submission lands, since the two SharePoint columns above are still missing.
Confirm that end by submitting through a real invite link and watching the row
change, or from Jotform's own webhook delivery log.
