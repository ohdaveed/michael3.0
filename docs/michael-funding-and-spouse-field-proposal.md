# For Michael's approval: trust funding wording and the spouse question

Draft, 2027-01-01. Nothing here is live. Both changes answer Michael's email of
December 31, 2026.

## 1. How the site describes trust funding

**Why:** Michael wrote that clients get a completed and funded trust, and that
he follows up to make sure each account was actually funded. The site says
clients retitle accounts themselves, with a checklist and coaching.

| Where                    | Today                                                                                        | Proposed                                                                                                                                    |
| ------------------------ | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Homepage, funding        | "…coaches you through the rest, account by account."                                         | "He guides you through the rest, account by account, and follows up to confirm each one is funded."                                         |
| About                    | "…coaches you through retitling bank and brokerage accounts."                                | "…guides you through retitling bank and brokerage accounts. He follows up to confirm each one is funded."                                   |
| Living Trusts            | "You retitle checking, savings, and non-retirement brokerage accounts…"                      | "Michael guides you through retitling checking, savings, and non-retirement brokerage accounts… He follows up to confirm each one is done." |
| Process, step 8          | "…hands you a funding checklist for bank and brokerage accounts."                            | Adds: "He guides you through each one and follows up to confirm it is funded."                                                              |
| FAQ, transferring assets | "Michael provides checklists and preps deeds so nothing sits outside the trust by accident." | "Michael prepares the deed, guides you through each account, and follows up to confirm it is funded."                                       |
| Homepage quiz            | "…coaches you through retitling the rest."                                                   | "…guides you through retitling the rest, and follows up to confirm it is done."                                                             |
| Process guided tour      | "…walks you through funding each account."                                                   | "…guides you through funding each account, and follows up to confirm it is done."                                                           |

The FAQ answer appears twice in the page: once for visitors and once for search
engines.

**Questions for Michael**

- Is the follow-up part of every living trust package, at no extra charge?
- Does it cover every account, or only bank and brokerage accounts?
- The package lists still say "funding checklist". Should they say that
  follow-up is included?

## 2. The spouse or partner question on the request form

**Why:** Michael wrote that asking for a spouse's full name before trust is
earned is premature. The Process page also tells people to leave out family
specifics at this stage.

**Proposed:** hide the question on the request form. Michael asks for the name
in his own reply, before the consultation, and runs the conflict check then.

**Question for Michael:** does that leave enough time for your conflict check?
The pipeline spec has a preliminary check before the consultation, and its
procedure is still open (`docs/client-pipeline.md`, [D7]).

**Steps, once approved** (edits to the form go live immediately):

1. In Jotform, open form `261987912769074`.
2. Open the properties of "Spouse or partner's full name (if applicable)" and
   turn on **Hide field**. Hide it rather than delete it, so the names on past
   requests are kept.
3. Load `contact.html` on a phone and a computer. Check that the question is
   gone and the submit button is visible.
4. In `contact.html`, lower the form's starting `height` to match the shorter
   form, or blank space shows above Jotform's banner on computers.

The server already accepts requests without this name. Michael's notification
email and Clio then leave that line out.
