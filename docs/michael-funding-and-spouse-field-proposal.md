# Trust funding wording and the spouse question

**Approved 2027-01-01**, as relayed by David. Both changes answer Michael's email
of December 31, 2026. The decisions:

- Follow-up is part of every living trust package, at no extra charge, and
  covers every account.
- The package lists keep saying "funding checklist".
- The request form no longer asks for a spouse or partner's name. Michael asks
  for it before the consultation, in time for the conflict check.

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

## 2. The spouse or partner question on the request form

**Why:** Michael wrote that asking for a spouse's full name before trust is
earned is premature. The Process page also tells people to leave out family
specifics at this stage.

**Done 2027-01-01:** the question is hidden, not deleted, in Jotform form
`261987912769074`, so the names on past requests are kept. To bring it back,
select the question in the builder and choose **Show**, then raise the form's
starting `height` in `contact.html` (1326 without the question, 1480 with it).

The server already accepts requests without this name. Michael's notification
email and Clio then leave that line out.
