# Proposal for Michael: conflict information and fit notes in the website AI agent

Status: DRAFT for Michael's review. Nothing here is built. This is a proposal, not legal advice, and every rule and wording choice in it is Michael's to change or reject.

Related: the agent's current brief is in `docs/jotform-ai-agent.md`. The open conflict-check decision is **[D7]** in `docs/client-pipeline.md`.

## The idea in one paragraph

The agent already collects a consultation request. This proposal has it collect two more things: the names you would need for a preliminary conflict check, and a short private note suggesting whether the matter fits the practice. Both go to you with the request. The agent never tells a visitor that they are cleared, that there is no conflict, or that you will take their matter. You make every one of those decisions, as you do now.

## What the agent would not do

- Run a conflict check. It can't see your client records in Clio, so any answer it gave would be a guess.
- Tell a visitor they are a good fit or a bad fit.
- Say or suggest that you have agreed to represent them.
- Ask for more than names and relationships at this stage. No account numbers, asset values or family history.

## Part 1: names for a preliminary conflict check

The agent would ask for these names after the visitor picks a service. Please confirm the list for each type of matter, or change it.

| Service the visitor picks                                 | Names the agent asks for                                                                |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Complete Living Trust Package, Will Only, Trust Amendment | Spouse or partner, if they want them included (already asked today)                     |
| Power of Attorney, Advance Health Care Directive          | The person who will be named as agent, if known                                         |
| Probate Administration, Trust Administration              | The person who died; the executor or trustee; other beneficiaries or heirs they know of |
| Not sure yet / another need                               | Anyone else involved in the matter                                                      |
| Any service                                               | Anyone they are in a dispute with about the matter, if there is one                     |

Proposed wording for the agent, asked once before the names:

> "So Michael can check for conflicts of interest before your consultation, may I have the names of the other people involved? Names and how they're related to you are enough for now."

If the visitor asks why:

> "Michael checks that he doesn't already represent anyone else involved. It's a standard step for law firms, and only the names are needed."

If the visitor would rather not give names, the agent says that's fine and submits the request without them. You can ask at the consultation.

**Question for Michael:** do you want any of these names collected before you've reviewed the request, or only after you decide to go ahead? (This is the timing part of [D7].)

## Part 2: a private fit note for you

With each request the agent would attach a note that only you see. The visitor never sees it.

- **Suggested fit:** Likely fit / Unclear / Probably outside the practice
- **Reason:** one line, for example "Living trust for a married couple in San Francisco" or "Asks about a divorce"
- **Urgency:** a deadline or court date they mentioned, if any

The note is a suggestion to save you reading time. You still decide, and the pipeline already has a "Not a Fit" stage for matters you decline.

## Part 3: what the agent says when a request may be outside the practice

When a visitor describes something outside the practice areas, the agent would say this, then still offer to send the request:

> "Michael's practice covers living trusts and wills, powers of attorney, advance health care directives, trust amendments, probate administration and trust administration. What you've described may be outside that, but you're welcome to send a request and Michael will let you know."

**Question for Michael:** which matters should trigger this message? Some possibilities to confirm or cross out: divorce or custody, lawsuits between family members over an estate, property outside California, business formation, tax disputes, criminal matters.

## Part 4: automatic booking links

Today, a request where the visitor picks only "Complete Living Trust Package" gets a booking link by email automatically, with no review by you first. If the agent starts collecting names for a conflict check, a visitor could book a consultation before anyone has looked at those names.

Options:

1. Keep automatic booking links as they are. The conflict check happens before or at the consultation.
2. Turn off automatic booking links whenever the request lists other people's names, so you review those requests first.
3. Turn off automatic booking links altogether until the conflict procedure is settled.

## Decisions for Michael

- [ ] Part 1: the list of names to collect for each service is right, or changed as marked.
- [ ] Part 1: the wording for asking for names, and for explaining why, is approved.
- [ ] Part 1: names are collected before your review, or only after (timing for [D7]).
- [ ] Part 2: you want the private fit note, yes or no.
- [ ] Part 3: the "may be outside the practice" wording is approved, and the list of matters that trigger it is confirmed.
- [ ] Part 4: option 1, 2 or 3 for automatic booking links.

## What happens after you decide

Nothing changes on the website or the server until you sign off. After that, the work is: new fields on the consultation request form, the server passing them to Clio Grow and the Client Pipeline list, and an updated agent brief for you to approve word for word before the agent goes live.
