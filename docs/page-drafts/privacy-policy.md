# Privacy Policy: draft for attorney review

**Prepared for:** Michael Lehr, Attorney at Law (State Bar of California #235888)
**Replaces:** `public/privacy-policy.html` (last updated February 2026)
**Resolves:** `LEGAL-03` and the privacy-page part of `LEGAL-06` in `docs/audits/site-audit.md`
**Status:** Draft. Not for publication until Michael approves it and answers the editorial notes.

Every statement about what the website collects was checked against the site's code on 2026-12-06 (`cb566b3`). Anything that depends on how Michael runs the practice is marked `[Editorial Note for Michael]` and has not been filled in.

## What changed from the live page, and why

| Live page says                                                         | Draft says                                                                                                                | Why                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "we," "our," "us"                                                      | "Michael Lehr" / "Michael" / "the firm"                                                                                   | Solo practice. Plural pronouns can imply a larger firm (CRPC 7.1, 7.5; `LEGAL-06`).                                                                                                                                  |
| Generic "cookies and similar tracking technologies"                    | Names Google Analytics 4, Calendly, Tally, Microsoft 365 and Bluehost                                                     | CalOPPA (Bus. & Prof. Code § 22575) requires the categories of third parties that receive personal information. `LEGAL-03`.                                                                                          |
| Nothing on Do Not Track                                                | States how the site responds to Do Not Track signals and to Global Privacy Control                                        | Required by CalOPPA § 22575(b)(5)–(6).                                                                                                                                                                               |
| Lists CCPA rights as if they apply                                     | Says the firm does not sell or share personal information, and offers access, correction and deletion requests regardless | The CCPA/CPRA applies to businesses above revenue or data-volume thresholds. A solo practice is very likely below them, so promising statutory rights implies obligations the firm may not have. Michael to confirm. |
| "Information you provide … is protected by attorney-client privilege"  | Separates website inquiries (not confidential) from consultations and representation (confidential)                       | Privilege does not attach to an unsolicited web-form message. The contact form already says it is not confidential (PR #170). Matches `LEGAL-04`.                                                                    |
| Retention "according to California State Bar guidelines … seven years" | Retention period left for Michael                                                                                         | No State Bar rule sets a seven-year client-file period. CRPC 1.15 sets five years for trust-account records only. The figure is Michael's to supply.                                                                 |
| "Continued use … constitutes acceptance"                               | Removed                                                                                                                   | A privacy notice is a disclosure, not a contract. The clause adds nothing and reads as overreach.                                                                                                                    |
| "Receive a copy of your data in portable format"                       | Removed                                                                                                                   | Portability is a CCPA right. See the CCPA row above.                                                                                                                                                                 |
| Contact: address, form, email                                          | Adds phone (415) 800-1795                                                                                                 | `LEGAL-06`.                                                                                                                                                                                                          |
| Nothing on the website chat                                            | Names Clio Grow, says what the chat collects, and says chat messages are not confidential                                 | The chat widget was added in #182 after the live policy was written.                                                                                                                                                 |
| SMS section (added in #183)                                            | Kept nearly word for word, as its own section                                                                             | Carrier registration reviews this wording, so it changes only from "we" to "Michael."                                                                                                                                |

## Editorial notes for Michael

- [ ] **Client-file retention.** How long do you keep the rest of a closed client file, including the SSN form data, and will your engagement letter say so? The draft says "[RETENTION PERIOD]" and "[PURPOSE]". California sets no fixed period (State Bar Formal Opn. 2001-157). Without an agreement, the State Bar's proposed Formal Opn. Interim 19-0004 (May 2026, not final) expects notice to the client before a closed file is destroyed.
- [ ] **Original wills held for safekeeping.** The new "Original signed documents" line follows Probate Code §§ 700–735: secure storage (§ 710), no storage fee without a signed agreement (§ 714), and the deposit ends only by return, or by transfer after an unanswered 90-day notice with notice to the State Bar (§§ 731–733). Confirm where originals are kept, and whether clients sign the § 715 safekeeping acknowledgment.
- [ ] **CCPA position.** Confirm the firm is below the CCPA thresholds (annual gross revenue over roughly $26.6 million, or personal information of 100,000+ California consumers or households a year, or half of revenue from selling or sharing it). If so, the draft's wording stands.
- [ ] **Clio.** The website chat runs on Clio Grow (added in #182), so Clio is now listed. Do you also use Clio Grow for intake records, or Clio Manage or Clio Payments for client files and billing? If so, say which, and the table entry will cover them.
- [ ] **Who sends text messages?** The SMS section (from #183) is kept nearly word for word, because carrier registration reviews that wording. Which service sends the texts (Clio Grow, Microsoft, another)? It belongs in the "Who receives information" table. The #183 wording says the number is not shared "for marketing or any other purpose," but the texting service necessarily receives it. The usual carrier wording is "for marketing or promotional purposes," which leaves room for the service that sends the texts. Michael to choose; changing it may mean updating the carrier registration to match.
- [ ] **Chat assistant.** If the Clio Grow chat answers automatically (a bot or AI) instead of a person, say so in the chat greeting and here. California's B.O.T. Act (Bus. & Prof. Code § 17941) requires disclosing a bot used to encourage a purchase of services. The draft has a bracketed sentence for this.
- [ ] **Webhook service hosting.** Contact-form and booking notifications are processed by a small server before reaching your Microsoft 365 mailbox and SharePoint list. That server was hosted on Railway, which is no longer in use. David to confirm where it runs now, so the policy names the right provider.
- [ ] **Marketing email.** Do you send newsletters or other marketing email? If not, the "Marketing" paragraph can say so outright.
- [ ] **Effective date.** Set on publication.

---

# Privacy Policy

**Effective date:** [SET ON PUBLICATION]

Michael Lehr, Attorney at Law, is a solo estate planning practice at One Sansome Street, Suite 1400, San Francisco, CA 94104 (State Bar of California #235888). This policy explains what information the website at www.lehr-law.com collects, how Michael uses it, and who else receives it. It also covers information you give Michael when you book a consultation or become a client.

## Website inquiries are not confidential

Contacting Michael through this website does not create an attorney-client relationship. Please do not send confidential or time-sensitive details through the contact form, the website chat or the booking calendar. Michael treats what you send with care, but it is not protected by the attorney-client privilege until he agrees to represent you.

Information you share during a consultation is kept confidential under the California Rules of Professional Conduct, Rule 1.18, even if you do not hire Michael. Once you become a client, your information is protected by Business and Professions Code § 6068(e) and the attorney-client privilege.

## Information Michael collects

**Information you provide.**

- **Contact form** (hosted by Tally): your name, email address, phone number, the service you are asking about, and your message.
- **Website chat** (provided by Clio Grow): the messages you type, the topic you pick, and any name, email address or phone number you choose to give. [Editorial Note for Michael: if the chat answers automatically, add: "Chat replies may come from an automated assistant, not from Michael. Michael reviews the conversation before following up."]
- **Booking calendar** (hosted by Calendly): your name, email address, phone number if you give one, the appointment time, and answers to any booking questions.
- **Preparation questionnaire** (hosted by Tally, optional, offered after you book): the answers you choose to give. The link fills in your name, email address and appointment time from your booking, so you don't retype them.
- **Text messages:** your mobile number and your messages, if you agree to receive texts.
- **During a consultation or representation:** family, asset, property, beneficiary and financial information needed to give legal advice and prepare documents.

**Information collected automatically.**

- **Google Analytics 4** records pages visited, the referring site, approximate location (city level), device and browser type, and how long pages take to load. It also records whether you started or finished the planning quiz and how many planning gaps it found, along with technical error reports. These events never include your name, email, phone number, messages, quiz answers or booking details. When you arrive from a booking confirmation, your name, email and appointment time are removed from the page address before Google Analytics sees it.
- **Server logs** at the site's host, Bluehost, record IP addresses, browser type and pages requested, as almost every website does.
- **Your own device:** the trust funding checklist saves your ticked items in your browser's local storage, so they are still there when you come back. That information stays on your device. It is never sent to Michael or anyone else, and clearing your browser data deletes it.

The website does not use advertising cookies, remarketing pixels or social media trackers.

## How Michael uses information

- To respond to your inquiry and schedule your consultation
- To check for conflicts of interest before taking on a matter
- To give legal advice, prepare documents and carry out your representation
- To send appointment confirmations, reminders and matter-related messages
- To meet legal, ethical and record-keeping obligations
- To understand, in aggregate, which pages are useful and to fix website errors

Michael does not sell your personal information. He does not share it for cross-context behavioral advertising.

## Who receives information

Michael uses these service providers. Each one receives only what it needs to do its job:

| Provider                                                    | What it handles                                                      |
| ----------------------------------------------------------- | -------------------------------------------------------------------- |
| Google (Google Analytics 4)                                 | Website usage statistics, as described above                         |
| Calendly                                                    | Consultation bookings                                                |
| Tally                                                       | Contact form and preparation questionnaire                           |
| Clio (Clio Grow)                                            | Website chat conversations [and intake records, if Michael confirms] |
| [SMS provider, to confirm]                                  | Text messages                                                        |
| Microsoft (Microsoft 365, including Outlook and SharePoint) | Email and the firm's record of inquiries and client matters          |
| Bluehost                                                    | Website hosting and server logs                                      |

Each provider has its own privacy policy, including [Clio's](https://www.clio.com/privacy/). Calendly, Tally and the Clio Grow chat appear inside this site's pages, but the information you type into them goes directly to those services.

Michael may also share information:

- With courts, county recorders and government agencies, when your matter requires it or the law demands it
- With people you authorize, such as financial institutions, title companies, accountants, trustees or family members
- To protect his legal rights or respond to lawful process, within the limits of his duty of confidentiality

## Do Not Track and Global Privacy Control

The website does not change its behavior in response to browser "Do Not Track" signals, because there is no common standard for them. The website does not sell or share personal information, so there is nothing for a Global Privacy Control signal to opt you out of.

Google Analytics collects usage information across visits to this site. Michael does not allow other companies to track you across websites through this site.

To keep Google Analytics from collecting your visits, use Google's [opt-out browser add-on](https://tools.google.com/dlpage/gaoptout) or block cookies for this site in your browser settings. The site works normally either way.

## Marketing

[Editorial Note for Michael: confirm. Suggested text if no newsletter is sent:] Michael does not send marketing email or newsletters, and does not give your information to anyone else for their marketing.

## Text messaging (SMS)

Michael Lehr, Attorney at Law does not share your mobile number or text messaging consent with third parties for marketing or any other purpose.

With your consent, the firm may send conversational and appointment-related text messages regarding your consultation or legal matter. Message frequency may vary. Message and data rates may apply. You can reply STOP to any text message at any time to stop receiving messages, or reply HELP for assistance (or contact Michael at (415) 800-1795 or michael@lehr-law.com).

## How long information is kept

- **Website inquiries that do not become matters:** kept as long as needed to respond, check conflicts and keep a record of who contacted the firm.
- **Client files:** kept for [RETENTION PERIOD] after a matter ends. Some records must be kept longer by law, including trust-account records, which are kept for at least five years (CRPC 1.15).
- **Original signed documents** that Michael holds for safekeeping, such as wills, are not destroyed without your consent. He returns them when you ask. After your death he delivers an original will to the court as California law requires (Probate Code § 8200).
- **Identification numbers, such as Social Security numbers:** kept only as long as needed for [PURPOSE], then deleted. [Editorial Note for Michael/David: name the purpose and how long Jotform keeps these submissions.]
- **Disposal:** records containing personal information are shredded or erased when they are no longer kept (Civil Code § 1798.81).
- **Google Analytics data:** [Editorial Note for Michael/David: confirm the GA4 retention setting. The default is 2 months; the maximum on the free tier is 14 months.]

## Security

Michael uses reasonable administrative and technical safeguards suited to a law practice, including encrypted (HTTPS) connections for the whole website. No website or email system is completely secure. If a breach affects your personal information, Michael will notify you as California law requires (Civil Code § 1798.82).

## Your choices and requests

You can ask Michael to:

- Tell you what personal information he holds about you
- Correct information that is wrong
- Delete information he does not need to keep

Michael will verify your identity before acting on a request. He may need to keep some records to meet professional and legal obligations, such as conflict-check records and client files. If so, he will tell you which ones.

California residents may also ask whether the firm has shared personal information with third parties for their direct marketing (Civil Code § 1798.83). It has not.

## Children

This website is meant for adults and is not directed to children under 13. Michael does not knowingly collect information from children through the website. Information about minor children that a parent provides for an estate plan is handled as client information.

## Changes to this policy

When this policy changes, the new version will be posted here with a new effective date. If a change affects how information you already gave is used, Michael will tell you directly.

## Contact

Questions or requests about this policy:

Michael Lehr, Attorney at Law
One Sansome Street, Suite 1400, San Francisco, CA 94104
Phone: (415) 800-1795
Email: michael@lehr-law.com
