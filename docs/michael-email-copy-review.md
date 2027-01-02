# Client email copy for Michael's review

Five emails go to people who contact the firm. They are drafted but switched off, so nothing has reached a client yet. Please read them, answer the questions at the end, and say if any wording should change.

## 1. Acknowledgment (sent after a consultation request)

**Subject:** Your consultation request to Michael Lehr

> Hello {first name},
>
> Thank you for reaching out. Michael has received your consultation request. He reads every request himself and usually replies within two business days.
>
> What to expect next: {link to the What to Expect page}
>
> If your matter is a good fit, Michael will email you a link to schedule a consultation.
>
> The consultation is complimentary, and there is no obligation to proceed. If you decide to work with Michael, he will provide a written fee agreement before any work begins.
>
> Requesting a consultation does not create an attorney-client relationship. Please refrain from sharing confidential details (finances, beneficiaries, health information) until Michael has agreed to represent you.
>
> Lehr Law · Estate Planning · San Francisco

## 1a. Acknowledgment with a booking link (Complete Living Trust Package only)

A request whose only service is the Complete Living Trust Package gets this version instead, with a single-use booking link, and no wait for your review.

**Subject:** Choose a time for your consultation with Michael Lehr

> Hello {first name},
>
> Thank you for requesting a consultation. You may choose a time with Michael now:
>
> {Choose a consultation time: single-use booking link}
>
> The consultation runs 45 minutes, by phone, Zoom, or Microsoft Teams.
>
> This link is personal to you and may be used once. If none of the available times work for you, please reply to this email.
>
> What to expect next: {link to the What to Expect page}
>
> The consultation is complimentary, and there is no obligation to proceed. If you decide to work with Michael, he will provide a written fee agreement before any work begins.
>
> Requesting a consultation does not create an attorney-client relationship. Please refrain from sharing confidential details (finances, beneficiaries, health information) until Michael has agreed to represent you.
>
> Lehr Law · Estate Planning · San Francisco

## 1b. Booking invitation (sent when you click Approve in a new-lead email)

**Subject:** Choose a time for your consultation with Michael Lehr

> Hello {first name},
>
> Michael has read your consultation request and would like to meet with you. Please choose a time that works for you:
>
> {Choose a consultation time: single-use booking link}
>
> The consultation runs 45 minutes, by phone, Zoom, or Microsoft Teams.
>
> This link is just for you and works once. If none of the times suit you, reply to this email.
>
> The consultation is complimentary, and there is no obligation to proceed. If you decide to work with Michael, he will provide a written fee agreement before any work begins.
>
> Requesting a consultation does not create an attorney-client relationship. Please refrain from sharing confidential details (finances, beneficiaries, health information) until Michael has agreed to represent you.
>
> Lehr Law · Estate Planning · San Francisco

## 2. Questionnaire invitation (sent when you mark a client "Consult Held")

_Decided 2026-12-19:_ the email gives no review time on purpose. It says Michael reviews the answers and a fee agreement comes next, without saying when.

**Subject:** Your estate planning questionnaire from Michael Lehr

> Hello {first name},
>
> Thank you for meeting with Michael. The next step is a short online questionnaire about your family, assets, and wishes. It takes about 20-30 minutes, and you can save your progress and come back to it.
>
> Start here: {link, with name, email and phone prefilled}
>
> Only the questions that apply to you will appear, and approximate numbers are fine.
>
> When you submit it, Michael will review your answers. The next step after that is a fee agreement for you to review and sign.
>
> Please do not send Social Security numbers by email. Enter them in this separate encrypted form instead: {link to the encrypted form, with name and email prefilled}
>
> _(Until the encrypted form is ready, this paragraph reads: "Please do not send Social Security numbers by email. Michael will ask for them separately, through an encrypted form.")_
>
> Lehr Law · Estate Planning · San Francisco

## 3. Decline email (sent when you click Decline / Not a fit)

**Approved by Michael on 2026-12-18, and live:** `DECLINE_ENABLED` and `DECLINE_EMAIL_ENABLED` were set in production that day. Conflict declines use Template A so the email never mentions a conflict. The referral paragraph is included when the referral checkbox stays checked. When the client was already sent a booking link, both templates add a line after the opening: "Please disregard the scheduling link sent to you earlier."

### Template A — General decline (Conflict, At capacity, Not a fit)

**Subject:** Your inquiry to Michael Lehr

> Hello {first name},
>
> Thank you for contacting Lehr Law. Michael reviewed your request and is not able to take on this matter.
>
> If you are looking for another California attorney, the Bar Association of San Francisco runs a Lawyer Referral and Information Service. You can reach them at (415) 989-1616 or https://www.sfbar.org/lris/.
>
> Because legal deadlines can apply to estate and probate matters, please do not wait to speak with another attorney if you need legal help.
>
> This message does not create an attorney-client relationship, and Michael has not given legal advice on your situation.
>
> Lehr Law · Estate Planning · San Francisco

### Template B — Outside practice area

**Subject:** Your inquiry to Michael Lehr

> Hello {first name},
>
> Thank you for contacting Lehr Law. Michael's practice is focused on California estate planning, trust administration, and probate, so he is not able to assist with this matter.
>
> If you are looking for another California attorney, the Bar Association of San Francisco runs a Lawyer Referral and Information Service. You can reach them at (415) 989-1616 or https://www.sfbar.org/lris/.
>
> Because legal deadlines can apply to estate and probate matters, please do not wait to speak with another attorney if you need legal help.
>
> This message does not create an attorney-client relationship, and Michael has not given legal advice on your situation.
>
> Lehr Law · Estate Planning · San Francisco

## 4. Reminders (sent when a client stalls)

Off by default (`CLIENT_NUDGES_ENABLED`). Each kind goes out at most twice, on weekday mornings. Putting `[NO NUDGE]` in a client's Notes stops both kinds for that client. Every reminder is logged in Pipeline Activity.

### 4a. Booking reminder (3 and 6 business days after the booking link, if no consultation is booked)

**Subject:** Reminder: choose a time for your consultation with Michael Lehr _(the second one: "Last reminder: …")_

> Hello {first name},
>
> A quick reminder that Michael would like to meet with you about your estate planning request. Please choose a time that works for you:
>
> _(The second one opens: "This is a last reminder that Michael would still like to meet with you. If you would still like a consultation, please choose a time:")_
>
> {button: Choose a consultation time, with a new single-use link}
>
> This link is new and works once. If none of the times suit you, or you have decided not to go ahead, reply to this email and let us know.
>
> Lehr Law · Estate Planning · San Francisco

### 4b. Questionnaire reminder (5 and 10 business days after the questionnaire, if it hasn't come back)

**Subject:** Reminder: your estate planning questionnaire _(the second one: "Last reminder: …")_

> Hello {first name},
>
> A quick reminder about your estate planning questionnaire. Michael needs it before he can prepare your plan. It takes about 20-30 minutes, and you can save your progress and come back to it.
>
> _(The second one opens: "This is a last reminder about your estate planning questionnaire.")_
>
> Continue here: {the same prefilled questionnaire link}
>
> If you have questions, or have already sent it, reply to this email.
>
> Lehr Law · Estate Planning · San Francisco

## Questions

Michael approved questions 1 to 7 on 2026-12-07. Questions 2 and 3 were settled together:

- The questionnaire stays unencrypted, so clients can still save their progress and come back. Jotform's encrypted forms can't save and resume. Email 2 no longer says "private and encrypted".
- Social Security numbers go in a separate encrypted form, not the questionnaire. Email 2 says Michael will ask for them that way, rather than in person.

Before email 2 is switched on, someone still has to do two things in Jotform:

- remove the Social Security number fields from the questionnaire;
- build the separate encrypted form. Michael finished Jotform's authentication step on 2026-12-07, so a form can now ask for Social Security numbers.

Question 8 was added after that review and is still open.

1. **Reply time.** The acknowledgment says "usually replies within two business days", matching the site. Is that the promise you want to make?
2. **Encryption claim.** The invitation says the questionnaire is "private and encrypted". The questionnaire's encryption setting is not on yet. It will be turned on before this email is enabled. If it is not, this sentence has to come out.
3. **Social Security numbers.** The invitation says you collect them in person, but the questionnaire itself asks for them. Which is right? If it is in person, the question should come out of the form. If it is online, the email should say so. Either way, Jotform will not let a form ask for Social Security numbers until you complete its authentication step. You should already have an email from Jotform asking you to verify; please find it (check spam) and follow it, or tell me and I will help you resend it.
4. **Timing.** The invitation goes out when you move a client to "Consult Held", so you approve each one by making that change. Is that the trigger you want?
5. **Attorney-client note.** Does the "does not create an attorney-client relationship" sentence say what you want it to?
6. **Automatic booking for the trust package.** Email 1a sends a booking link without your review when someone asks only about the Complete Living Trust Package. You would see the request after the link has gone out. Is that what you want, or should every request wait for your Approve click?
7. **Replies.** Emails 1a and 1b say "If none of the times suit you, reply to this email." Replies come to your inbox. Is that how you want people to ask for another time?
8. **Fee note.** Emails 1, 1a and 1b now say: "The consultation is complimentary, and there is no obligation to proceed. If you decide to work with Michael, he will provide a written fee agreement before any work begins." It uses only what the site already says. If nothing is paid until the fee agreement is signed, the emails could add "Nothing is due until you sign it." Is that right?
9. **Gift question.** The new questionnaire asks: "Have you ever given one person more than the annual gift tax exclusion in a single year (for 2026, $19,000), or filed a federal gift tax return (Form 709)?" The limit changes every year ($20,000 for 2027), so the figure will need updating each January. Is this wording right?
10. **Children's Social Security numbers.** The encrypted form asks only for yours and your spouse's or partner's. Do you also need your children's?
11. **Health care agent.** You dropped the health care preferences section, but the questionnaire still asks who your clients want as health care agent (first, second and optional third choice). Keep it?
12. **Encrypted form link.** The invitation now links the encrypted Social Security number form directly (see email 2). Is that how you want to collect them?
13. **Confirmation email to the client.** After they submit, Jotform sends: "Thank you. Michael will review your answers and be in touch. If you need to correct something, use this link:" with a link to edit their answers. It contains none of their answers. Is that wording right?
14. **Decline email templates.** Do Templates A and B (including the legal-deadline caution sentence and the Bar Association of San Francisco LRIS phone number `(415) 989-1616` and link) say what you want before we enable `DECLINE_EMAIL_ENABLED`?
15. **When to share confidential details.** Emails 1, 1a and 1b used to say "until Michael requests them". They now say "until Michael has agreed to represent you", as the website does. Is that right? The questionnaire (email 2) asks for family and financial details before the fee agreement, while the website puts the fee agreement first. Which order do you want?
