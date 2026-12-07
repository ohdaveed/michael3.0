"use strict";

// Sent when Michael approves a consultation request from his new-lead email
// (lib/booking-approval.js). Copy is DRAFT pending Michael's approval [D17].

const { escapeHtml } = require("./html");
const { bookingButtonHtml } = require("./lead-ack");

function buildBookingInviteEmail({ firstName, bookingUrl }) {
  const greeting = firstName ? `Hi ${firstName},` : "Hello,";
  const subject = "Book your consultation — Lehr Law";

  const text = [
    greeting,
    ``,
    `Thanks for your consultation request. Michael has reviewed it and would`,
    `be glad to meet. Please choose a time that works for you:`,
    ``,
    bookingUrl,
    ``,
    `The link is for you and books one consultation.`,
    ``,
    `One note: until we agree to work together, there is no attorney-client`,
    `relationship, so please hold off on sharing confidential details until`,
    `Michael asks for them.`,
    ``,
    `Lehr Law — Estate Planning, San Francisco`,
  ].join("\n");

  const html = `
<div style="font-family:sans-serif;max-width:600px;margin:0 auto;color:#0b1d33">
  <p>${escapeHtml(greeting)}</p>
  <p>
    Thanks for your consultation request. Michael has reviewed it and would be
    glad to meet. Please choose a time that works for you.
  </p>
  ${bookingButtonHtml(bookingUrl)}
  <p>The link is for you and books one consultation.</p>
  <p style="font-size:13px;color:#6b6559">
    One note: until we agree to work together, there is no attorney-client
    relationship, so please hold off on sharing confidential details until
    Michael asks for them.
  </p>
  <p style="margin-top:24px;font-size:12px;color:#9a9088">
    Lehr Law &mdash; Estate Planning, San Francisco
  </p>
</div>`;

  return { subject, text, html };
}

module.exports = { buildBookingInviteEmail };
