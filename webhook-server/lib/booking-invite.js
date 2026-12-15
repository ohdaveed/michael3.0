"use strict";

// Sent when Michael approves a consultation request from his new-lead email
// (lib/booking-approval.js). Copy is DRAFT pending Michael's approval [D17].

const { escapeHtml } = require("./html");
const {
  bookingButtonHtml,
  CONSULT_FACTS,
  FEE_NOTE,
  noRelationshipNote,
  signOffHtml,
  SIGN_OFF_TEXT,
} = require("./lead-ack");

const ACTION = "Requesting a consultation";

function buildBookingInviteEmail({ firstName, bookingUrl }) {
  const greeting = firstName ? `Hello ${firstName},` : "Hello,";

  const text = [
    greeting,
    ``,
    `Michael has read your consultation request and would like to meet with`,
    `you. Please choose a time that works for you:`,
    ``,
    bookingUrl,
    ``,
    CONSULT_FACTS,
    ``,
    `This link is just for you and works once. If none of the times suit`,
    `you, reply to this email.`,
    ``,
    ...FEE_NOTE,
    ``,
    ...noRelationshipNote(ACTION),
    ``,
    SIGN_OFF_TEXT,
  ].join("\n");

  const html = `
<div style="font-family:sans-serif;max-width:600px;margin:0 auto;color:#0b1d33">
  <p>${escapeHtml(greeting)}</p>
  <p>
    Michael has read your consultation request and would like to meet with
    you. Please choose a time that works for you.
  </p>
  ${bookingButtonHtml(bookingUrl)}
  <p>${CONSULT_FACTS}</p>
  <p>
    This link is just for you and works once. If none of the times suit you,
    reply to this email.
  </p>${signOffHtml(ACTION)}
</div>`;

  return {
    subject: "Choose a time for your consultation with Michael Lehr",
    text,
    html,
  };
}

module.exports = { buildBookingInviteEmail };
