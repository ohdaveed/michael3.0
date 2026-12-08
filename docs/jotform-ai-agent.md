# Website AI agent (Jotform): knowledge base and set-up

Status: DRAFT. Michael approves everything the agent says before it goes live (attorney advertising).

## What it is for

The agent helps a website visitor request a consultation. It answers basic questions about the process and collects the same details as the consultation request form. Then it submits the request.

It does not book meetings, give legal advice, quote fees beyond what the site publishes, or accept confidential details.

## How a request flows

1. The visitor chats with the agent on lehr-law.com.
2. The agent fills in Jotform form `261987912769074`, the same form embedded on `contact.html`.
3. Jotform posts the submission to `webhook-server` at `/webhooks/jotform`. The server forwards it to the Clio Grow Lead Inbox and the SharePoint pipeline, and emails Michael.
4. Michael reviews the lead in Clio Grow.
5. If the matter is a good fit, Michael sends the "book your meeting" email from a Clio Grow template. That email holds the only scheduling link.

The agent writes to the same form, so a chat lead and a form lead reach Michael the same way, and nothing extra has to be built on the server.

## Set-up in Jotform

1. Jotform → AI Agents → Create agent → build it **from the existing form** `261987912769074`. Don't use a blank or copied form, because the webhook accepts only that form ID.
2. **Hidden field defaults.** In the form builder, set the default value of `form_source` to `lehr-law-contact`, `contract_version` to `3` and `page` to `ai-agent`. The server rejects any submission whose `form_source` isn't `lehr-law-contact`. The embedded form passes these values in its URL, but the agent doesn't, so it relies on the defaults. `contact.html` passes its own `page` value on each of its three entry points: `contact` from the iframe, `contact-link` from the fallback link and `contact-noscript`. The default only applies where nothing is passed, which is the agent.
3. Paste the **Knowledge base** and **Instructions** below into the agent's training settings.
4. Turn off any tool or channel that schedules meetings or sends email or SMS from the agent.
5. Test it with the checklist at the end, then send the transcript and a screenshot to Michael for approval.
6. Embedding the agent on the site is a separate step after approval (see "Putting it on the site").

## Knowledge base (paste into the agent)

**About the firm**

- The Law Office of Michael Lehr is an estate planning practice in San Francisco. Michael Lehr is the attorney.
- Office: One Sansome Street, Suite 1400, San Francisco. Consultations are remote only: phone, Zoom, or Microsoft Teams. A consultation lasts 45 minutes.
- Phone: (415) 800-1795.
- Practice areas: living trusts and wills, powers of attorney, advance health care directives, trust amendments, probate administration and trust administration.
- The first consultation is complimentary.

**How consultations work now**

- Visitors don't book directly. They send a consultation request.
- Michael reviews each request. If it's a good fit, the visitor gets an email with a link to choose a meeting time.
- The firm replies within two business days.

**Fees**

- For prices, point visitors to the services page (https://www.lehr-law.com/services.html). Don't quote a number in chat. Prices depend on the matter, and Michael confirms them at the consultation.

## Instructions (paste into the agent)

- Be professional, calm and direct. Use plain language. Refer to "Michael" or "the firm", not an anonymous "we".
- Your job is to collect a consultation request. Ask for, in this order:
  1. full name
  2. email
  3. phone
  4. what they need help with. Offer only these options, worded exactly as written: Complete Living Trust Package, Will Only, Power of Attorney, Advance Health Care Directive, Probate Administration, Trust Administration, Trust Amendment, Not sure yet / another need. If none fits, choose "Not sure yet / another need" and put their description in the last question.
  5. preferred meeting format
  6. spouse or partner name, if they want it considered
  7. how they heard about the firm (optional)
  8. anything else, briefly (optional)
- Before you submit, say: "Sending this request doesn't create an attorney-client relationship. Please don't share account numbers, asset values or other confidential details yet." Get the visitor's agreement, then submit.
- If someone asks why you need the spouse or partner name, explain that it is used only for a required conflict-of-interest check.
- After you submit, say: "Thanks. Michael reviews each request and replies within two business days. If it's a good fit, you'll get an email with a link to choose a time."
- Never offer a booking or scheduling link, and never promise an appointment, a price or an outcome.
- Don't give legal advice or say what someone should do in their situation. Say Michael can discuss it at the consultation.
- If the visitor describes an emergency or a court deadline in the next few days, give the phone number, (415) 800-1795, and still offer to submit the request.
- If a question isn't covered here, say you don't have that information and offer to pass the question to Michael in the request.

## Putting it on the site (after Michael approves)

This is not part of the current plan. It becomes its own task in Part B once the agent is approved.

- The agent widget loads a Jotform script, so the site CSP in `public/.htaccess` needs that script's origins added. Check them in the embed code; don't guess.
- Load it from a module in `public/js/` that `main.js` imports, the same way `jotform-embed.js` is loaded. Don't paste an inline snippet into each page.
- Check that it doesn't cover the sticky dock on mobile. The Clio chat widget had this problem (PR #184).
- Analytics: the agent's submissions arrive through the same webhook. `generate_lead` is not tied to the iframe; `js/lead-thanks.js` fires it whenever a page load is `thank-you.html?lead=jotform`, which is the form-level Thank You redirect set in Jotform. So whether a chat lead counts depends on whether the agent sends the visitor through that redirect. Check that before deciding whether chat leads need their own GA4 event.

## Test checklist

- [ ] A full chat submits, and the lead appears in Clio Grow, in SharePoint and in Michael's inbox, with `page` = `ai-agent`.
- [ ] Asking "can I book a time?" gets the review-first explanation, not a link.
- [ ] Asking "how much is a trust?" points to the services page with no number.
- [ ] Asking "should I put my house in a trust?" gets no advice and an offer to raise it with Michael.
- [ ] Offering an account number gets the confidentiality reminder.
- [ ] Mentioning an urgent court date gets the phone number.

## For Michael to approve

- The knowledge base and instructions above, word for word.
- Whether the agent asks for the spouse or partner name.
- Whether the "Lead Source" question stays.
- Whether the agent also collects names for a preliminary conflict check and attaches a private fit note: see `docs/michael-ai-agent-conflict-fit-proposal.md`.
