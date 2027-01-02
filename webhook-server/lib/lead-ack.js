"use strict";

// Client-facing acknowledgment email for website consultation requests —
// client-pipeline.md Flow D step 5: "received, here's what happens next"
// and, for good-fit matters, that Michael emails a scheduling link himself.
// There is no self-booking link: every request is screened first.
//
// Copy is DRAFT pending Michael's approval [D17]. The send is gated behind
// LEAD_ACK_ENABLED in server.js so deploying this code does not put
// unapproved copy in front of leads.

const WHAT_TO_EXPECT_URL = "https://www.lehr-law.com/what-to-expect.html";

// Mirrors public/js/reply-time.js, which this service cannot import (Railway
// builds only webhook-server/). lead-ack.test.js fails if they disagree.
const REPLY_TIME = "two business days";

// Mirror public/js/consultation.js for the same reason; lead-ack.test.js
// fails if either drifts from the site.
const CONSULT_MINUTES = 45;
const MEETING_OPTIONS = "phone, Zoom, or Microsoft Teams";
const CONSULT_FACTS = `The consultation runs ${CONSULT_MINUTES} minutes, by ${MEETING_OPTIONS}.`;

// Field values come from the form submission, so everything interpolated into
// the HTML body is escaped. Shared with the Michael-facing notification
// emails in server.js, which render the same untrusted form content.
const { escapeHtml } = require("./html");

// Sign-off and attorney-client note, shared with lib/booking-invite.js so
// every client email ends the same way.
const SIGN_OFF_TEXT = "Lehr Law · Estate Planning · San Francisco";
const SIGN_OFF_HTML =
  "Lehr Law &middot; Estate Planning &middot; San Francisco";

// `action` is what the client did, such as "Requesting a consultation". Two sentences, each under the copy checklist's 25 words.
// The "until" condition repeats the site's thank-you page; lead-ack.test.js
// fails if they disagree.
function noRelationshipNote(action) {
  return [
    `${action} does not create an attorney-client relationship.`,
    `Please refrain from sharing confidential details (finances, beneficiaries,`,
    `health information) until Michael has agreed to represent you.`,
  ];
}

// Wording taken from the site (process.html, estate-planning.html), which
// already promises a complimentary consultation and a written fee agreement
// before any work. Payment timing is Michael's to state, so it is left out.
const FEE_NOTE = [
  `The consultation is complimentary, and there is no obligation to proceed.`,
  `If you decide to work with Michael, he will provide a written fee agreement`,
  `before any work begins.`,
];

function signOffHtml(action) {
  return `
  <p>
    ${FEE_NOTE.join("\n    ")}
  </p>
  <p style="font-size:13px;color:#6b6559">
    ${noRelationshipNote(action).join("\n    ")}
  </p>
  <p style="margin-top:24px;font-size:12px;color:#9a9088">
    ${SIGN_OFF_HTML}
  </p>`;
}

// Without a bookingUrl: the acknowledgment for a message or a request that
// Michael will review. With one (a request approved automatically, see
// lib/booking-approval.js): the same email carries the single-use booking
// link in place of the reply-time promise.
// The service the client picked is left out of the copy: the labels don't
// read naturally mid-sentence ("about Will Only"), and the client knows what
// they asked about.
function buildLeadAckEmail({ firstName, bookingUrl }) {
  const greeting = firstName ? `Hello ${firstName},` : "Hello,";

  if (bookingUrl) {
    const thanks = "Thank you for requesting a consultation.";
    const action = "Requesting a consultation";
    const text = [
      greeting,
      ``,
      `${thanks} You may choose a time`,
      `with Michael now:`,
      ``,
      bookingUrl,
      ``,
      CONSULT_FACTS,
      ``,
      `This link is personal to you and may be used once. If none of the`,
      `available times work for you, please reply to this email.`,
      ``,
      `What to expect next: ${WHAT_TO_EXPECT_URL}`,
      ``,
      ...FEE_NOTE,
      ``,
      ...noRelationshipNote(action),
      ``,
      SIGN_OFF_TEXT,
    ].join("\n");

    const html = `
<div style="font-family:sans-serif;max-width:600px;margin:0 auto;color:#0b1d33">
  <p>${escapeHtml(greeting)}</p>
  <p>${escapeHtml(thanks)} You may choose a time with Michael now.</p>
  ${bookingButtonHtml(bookingUrl)}
  <p>${CONSULT_FACTS}</p>
  <p>
    This link is personal to you and may be used once. If none of the
    available times work for you, please reply to this email.
  </p>
  <p>
    In the meantime, you may review
    <a href="${WHAT_TO_EXPECT_URL}" style="color:#0b1d33">what to expect next</a>.
  </p>${signOffHtml(action)}
</div>`;

    return {
      subject: "Choose a time for your consultation with Michael Lehr",
      text,
      html,
    };
  }

  // Every acknowledgment without a booking link answers a consultation
  // request from the Jotform form (audit #242: it used to say "message").
  const received = "Michael has received your consultation request.";
  const action = "Requesting a consultation";
  const text = [
    greeting,
    ``,
    `Thank you for reaching out. ${received} He reads every`,
    `request himself and usually replies within ${REPLY_TIME}.`,
    ``,
    `What to expect next: ${WHAT_TO_EXPECT_URL}`,
    ``,
    `If your matter is a good fit, Michael will email you a link to schedule a`,
    `consultation.`,
    ``,
    ...FEE_NOTE,
    ``,
    ...noRelationshipNote(action),
    ``,
    SIGN_OFF_TEXT,
  ].join("\n");

  const html = `
<div style="font-family:sans-serif;max-width:600px;margin:0 auto;color:#0b1d33">
  <h2 style="color:#0b1d33">${escapeHtml(received.replace(/\.$/, ""))}</h2>
  <p>${escapeHtml(greeting)}</p>
  <p>
    Thank you for reaching out. Michael reads every request himself and
    usually replies within ${REPLY_TIME}.
  </p>
  <p>
    In the meantime, you may review
    <a href="${WHAT_TO_EXPECT_URL}" style="color:#0b1d33">what to expect next</a>.
  </p>
  <div style="margin:24px 0;padding:16px;background:#f5f0e8;border-left:3px solid #c5a55a">
    If your matter is a good fit, Michael will email you a link to schedule a
    consultation.
  </div>${signOffHtml(action)}
</div>`;

  return {
    subject: "Your consultation request to Michael Lehr",
    text,
    html,
  };
}

// Shared with lib/booking-invite.js so both emails show the same button.
// The plain link under it is for mail clients that strip or block buttons.
function bookingButtonHtml(bookingUrl) {
  return `<p style="margin:24px 0">
    <a href="${escapeHtml(bookingUrl)}" style="display:inline-block;padding:12px 20px;background:#0b1d33;color:#ffffff;text-decoration:none;border-radius:4px">Choose a consultation time</a>
  </p>
  ${plainLinkHtml(bookingUrl)}`;
}

// "If the button doesn't work" fallback, shared with lib/intake-invite.js.
function plainLinkHtml(url) {
  return `<p style="font-size:13px;color:#6b6559;word-break:break-all">
    If the link doesn't work, copy this address into your browser:<br />
    ${escapeHtml(url)}
  </p>`;
}

module.exports = {
  buildLeadAckEmail,
  bookingButtonHtml,
  plainLinkHtml,
  CONSULT_FACTS,
  CONSULT_MINUTES,
  MEETING_OPTIONS,
  FEE_NOTE,
  noRelationshipNote,
  signOffHtml,
  SIGN_OFF_TEXT,
  SIGN_OFF_HTML,
  REPLY_TIME,
};
