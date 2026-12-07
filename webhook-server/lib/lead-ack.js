"use strict";

// Client-facing acknowledgment email for website contact-form messages —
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

// Field values come from the form submission, so everything interpolated into
// the HTML body is escaped. Shared with the Michael-facing notification
// emails in server.js, which render the same untrusted form content.
const { escapeHtml } = require("./html");

function buildLeadAckEmail({ firstName, service }) {
  const greeting = firstName ? `Hi ${firstName},` : "Hello,";
  const hasService = service && service !== "(not specified)";
  const received = hasService
    ? `Your message about ${service} has been received.`
    : `Your message has been received.`;

  const subject = "Your message was received — Lehr Law";

  const text = [
    greeting,
    ``,
    `Thanks for reaching out. ${received} Michael reviews every message`,
    `personally and usually replies within ${REPLY_TIME}.`,
    ``,
    `What happens next: ${WHAT_TO_EXPECT_URL}`,
    ``,
    `Michael reviews each request personally. If your matter is a good fit,`,
    `he'll email you a link to choose a consultation time.`,
    ``,
    `One note: sending a message does not create an attorney-client`,
    `relationship, so please hold off on sharing confidential details`,
    `(finances, beneficiaries, health information) until Michael asks`,
    `for them.`,
    ``,
    `Lehr Law — Estate Planning, San Francisco`,
  ].join("\n");

  const html = `
<div style="font-family:sans-serif;max-width:600px;margin:0 auto;color:#0b1d33">
  <h2 style="color:#0b1d33">${escapeHtml(received.replace(/\.$/, ""))}</h2>
  <p>${escapeHtml(greeting)}</p>
  <p>
    Thanks for reaching out. Michael reviews every message personally and
    usually replies within ${REPLY_TIME}.
  </p>
  <p>
    In the meantime, here is
    <a href="${WHAT_TO_EXPECT_URL}" style="color:#0b1d33">what to expect next</a>.
  </p>
  <div style="margin:24px 0;padding:16px;background:#f5f0e8;border-left:3px solid #c5a55a">
    Michael reviews each request personally. If your matter is a good fit,
    he&rsquo;ll email you a link to choose a consultation time.
  </div>
  <p style="font-size:13px;color:#6b6559">
    One note: sending a message does not create an attorney-client
    relationship, so please hold off on sharing confidential details
    (finances, beneficiaries, health information) until Michael asks for
    them.
  </p>
  <p style="margin-top:24px;font-size:12px;color:#9a9088">
    Lehr Law &mdash; Estate Planning, San Francisco
  </p>
</div>`;

  return { subject, text, html };
}

module.exports = { buildLeadAckEmail, REPLY_TIME };
