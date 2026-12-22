# Privacy Policy: draft for attorney review

**Prepared for:** Michael Lehr, Attorney at Law (State Bar of California #235888)
**Replaces:** `public/privacy-policy.html` (last updated February 2026)
**Resolves:** `LEGAL-03` and the privacy-page part of `LEGAL-06` in `docs/audits/site-audit.md`
**Status:** Draft. Not for publication until Michael approves it and answers the editorial notes.

Every statement about what the website collects was checked against the site's code on 2026-12-12 (`db05550`). Anything that depends on how Michael runs the practice is marked `[Editorial Note for Michael]` and has not been filled in.

## What changed from the live page, and why

| Live page says                                                         | Draft says                                                                                                                | Why                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "we," "our," "us"                                                      | "Michael Lehr" / "Michael" / "the firm"                                                                                   | Solo practice. Plural pronouns can imply a larger firm (CRPC 7.1, 7.5; `LEGAL-06`).                                                                                                                                  |
| Generic "cookies and similar tracking technologies"                    | Names Google Analytics 4 (with Google signals), Jotform, Calendly, Clio, Railway, Microsoft 365 and Bluehost              | CalOPPA (Bus. & Prof. Code § 22575) requires the categories of third parties that receive personal information. `LEGAL-03`.                                                                                          |
| Nothing on Do Not Track                                                | States how the site responds to Do Not Track signals and to Global Privacy Control                                        | Required by CalOPPA § 22575(b)(5)–(6).                                                                                                                                                                               |
| Lists CCPA rights as if they apply                                     | Says the firm does not sell or share personal information, and offers access, correction and deletion requests regardless | The CCPA/CPRA applies to businesses above revenue or data-volume thresholds. A solo practice is very likely below them, so promising statutory rights implies obligations the firm may not have. Michael to confirm. |
| "Information you provide … is protected by attorney-client privilege"  | Separates website inquiries (not confidential) from consultations and representation (confidential)                       | Privilege does not attach to an unsolicited web-form message. The contact form already says it is not confidential (PR #170). Matches `LEGAL-04`.                                                                    |
| Retention "according to California State Bar guidelines … seven years" | Retention period left for Michael                                                                                         | No State Bar rule sets a seven-year client-file period. CRPC 1.15 sets five years for trust-account records only. The figure is Michael's to supply.                                                                 |
| "Continued use … constitutes acceptance"                               | Removed                                                                                                                   | A privacy notice is a disclosure, not a contract. The clause adds nothing and reads as overreach.                                                                                                                    |
| "Receive a copy of your data in portable format"                       | Removed                                                                                                                   | Portability is a CCPA right. See the CCPA row above.                                                                                                                                                                 |
| Contact: address, form, email                                          | Adds phone (415) 800-1795                                                                                                 | `LEGAL-06`.                                                                                                                                                                                                          |
| Nothing on Jotform, Clio or webhook routing                            | Names Jotform (forms), Calendly (emailed booking links), Clio Grow + Clio Manage, and Railway (webhook routing)           | Tally and the Clio Grow website chat widget are retired; consultation requests and intake forms now run on Jotform, and matter/billing status syncs with Clio Manage.                                                |
| Google signals disclosure (added in #205)                              | Kept and adapted from "we" to "Michael" / "the firm"                                                                      | Required by Google's Advertising Features policy once Google signals is active; matches `allow_ad_personalization_signals: false` (#201).                                                                            |
| SMS section (added in #183)                                            | Kept nearly word for word, as its own section                                                                             | Carrier registration reviews this wording, so it changes only from "we" to "Michael."                                                                                                                                |

## Editorial notes for Michael

- [ ] **Client-file retention.** How long do you keep the rest of a closed client file, including the SSN form data, and will your engagement letter say so? The draft says "[RETENTION PERIOD]" and "[PURPOSE]". California sets no fixed period (State Bar Formal Opn. 2001-157). Without an agreement, the State Bar's proposed Formal Opn. Interim 19-0004 (May 2026, not final) expects notice to the client before a closed file is destroyed.
- [ ] **Original wills held for safekeeping.** The new "Original signed documents" line follows Probate Code §§ 700–735: secure storage (§ 710), no storage fee without a signed agreement (§ 714), and the deposit ends only by return, or by transfer after an unanswered 90-day notice with notice to the State Bar (§§ 731–733). Confirm where originals are kept, and whether clients sign the § 715 safekeeping acknowledgment.
- [ ] **CCPA position.** Confirm the firm is below the CCPA thresholds (annual gross revenue over roughly $26.6 million, or personal information of 100,000+ California consumers or households a year, or half of revenue from selling or sharing it). If so, the draft's wording stands.
- [ ] **Clio.** Consultation requests forward to Clio Grow's Lead Inbox, and active matters and bill payment states sync from Clio Manage (`app.clio.com`). Confirm whether clients also pay invoices through Clio Payments (or another processor such as LawPay) so the "Who receives information" table can name payment processing accurately.
- [ ] **Who sends text messages?** The SMS section (from #183) is kept nearly word for word, because carrier registration reviews that wording. Which service sends the texts (Clio Grow, Microsoft, another)? It belongs in the "Who receives information" table. The #183 wording says the number is not shared "for marketing or any other purpose," but the texting service necessarily receives it. The usual carrier wording is "for marketing or promotional purposes," which leaves room for the service that sends the texts. Michael to choose; changing it may mean updating the carrier registration to match.
- [x] **Chat assistant (deferred unless re-enabled).** The Clio Grow website chat widget was removed. If an automated assistant (custom drawer in PR #187 or Jotform AI Agent) is enabled later, add the California B.O.T. Act disclosure (Bus. & Prof. Code § 17941) here and in the chat greeting before launch.
- [x] **Webhook service hosting.** Confirmed 2026-12-12: `webhook-server` runs on **Railway** (US region, single instance, routing form, booking and Clio events in transit without keeping a separate database). Named in the provider table below.
- [ ] **Marketing email.** Do you send newsletters or other marketing email? If not, the "Marketing" paragraph can say so outright.
- [ ] **Effective date.** Set on publication.

---

# Privacy Policy

**Effective date:** [SET ON PUBLICATION]

Michael Lehr, Attorney at Law, is a solo estate planning practice at One Sansome Street, Suite 1400 A1063, San Francisco, CA 94104 (State Bar of California #235888). This policy explains what information the website at www.lehr-law.com collects, how Michael uses it, and who else receives it. It also covers information you give Michael when you book a consultation or become a client.

## Website inquiries are not confidential

Contacting Michael through this website does not create an attorney-client relationship. Please do not send confidential or time-sensitive details through the consultation request form, the booking calendar or unsolicited email. Michael treats what you send with care, but it is not protected by the attorney-client privilege until he agrees to represent you.

Information you share during a consultation is kept confidential under the California Rules of Professional Conduct, Rule 1.18, even if you do not hire Michael. Once you become a client, your information is protected by Business and Professions Code § 6068(e) and the attorney-client privilege.

## Information Michael collects

**Information you provide.**

- **Consultation request form** (hosted by Jotform): your name, email address, phone number, the service you are asking about, and your message.
- **Booking calendar** (hosted by Calendly, reached through a single-use scheduling link Michael emails you if your inquiry is a fit): your name, email address, phone number if you give one, the appointment time, and answers to any booking questions.
- **Intake questionnaire and encrypted identification form** (hosted by Jotform, sent after your consultation): family, asset and planning answers you provide, plus a separate encrypted form when Social Security numbers are needed. The invitation link pre-fills your name, email address and phone number so you do not have to retype them.
- **Text messages:** your mobile number and your messages, if you agree to receive texts.
- **During a consultation or representation:** family, asset, property, beneficiary and financial information needed to give legal advice and prepare documents.

**Information collected automatically.**

- **Google Analytics 4** records pages visited, the referring site, approximate location (city level), device and browser type, and how long pages take to load. It also records whether you started or finished the planning quiz and how many planning gaps it found, along with technical error reports. These events never include your name, email, phone number, messages, quiz answers or booking details. When you arrive on a confirmation page, query parameters containing your name, email or appointment time are stripped from the page address before Google Analytics sees it.
- **Google signals** (part of Google Analytics): [Editorial Note for Michael/David: keep this bullet once Google signals is switched on in GA4, matching #205:] Where a visitor is signed in to a Google account and has allowed ads personalization, Google may associate that visit with the account and with the visitor's activity on other devices. This gives Michael aggregated reports on age range, gender, interests and repeat visits across devices. Michael receives those reports in aggregate only; they do not identify you, and he does not try to match them to you, to an inquiry, or to a client matter. The firm does not advertise through Google, and analytics requests are flagged so the data is not used for ads personalization.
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

| Provider                                                    | What it handles                                                                                                |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Google (Google Analytics 4, including Google signals)       | Website usage and aggregated demographic/cross-device statistics, as described above                           |
| Jotform                                                     | Consultation request form, post-consultation intake questionnaire, and encrypted identification form           |
| Calendly                                                    | Consultation bookings (via single-use scheduling links sent by email)                                          |
| Clio (Clio Grow and Clio Manage)                            | Prospective-client intake records, client matters, fee agreements, and billing [confirm Clio Payments if used] |
| Railway                                                     | Webhook service that routes form, booking and billing updates between Jotform, Calendly, Clio and Microsoft    |
| [SMS provider, to confirm]                                  | Text messages                                                                                                  |
| Microsoft (Microsoft 365, including Outlook and SharePoint) | Email, the firm's record of inquiries and matters, and client document folders                                 |
| Bluehost                                                    | Public website hosting and server logs                                                                         |

Each provider has its own privacy policy, including [Jotform's](https://www.jotform.com/privacy/), [Calendly's](https://calendly.com/legal/privacy-notice) and [Clio's](https://www.clio.com/privacy/). The consultation request form on the contact page is embedded from Jotform, so the information you type into it goes directly to Jotform.

Michael may also share information:

- With courts, county recorders and government agencies, when your matter requires it or the law demands it
- With people you authorize, such as financial institutions, title companies, accountants, trustees or family members
- To protect his legal rights or respond to lawful process, within the limits of his duty of confidentiality

## Do Not Track and Global Privacy Control

The website does not change its behavior in response to browser "Do Not Track" signals, because there is no common standard for them. The website does not sell or share personal information, so there is nothing for a Global Privacy Control signal to opt you out of.

Google Analytics collects usage information across visits to this site. Michael does not allow other companies to track you across websites through this site.

To limit Google Analytics and Google signals collection yourself, you can turn off Ads Personalization in your Google account settings, use Google's [opt-out browser add-on](https://tools.google.com/dlpage/gaoptout), or block cookies for this site in your browser settings. The site works normally either way.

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
One Sansome Street, Suite 1400 A1063, San Francisco, CA 94104
Phone: (415) 800-1795
Email: michael@lehr-law.com
