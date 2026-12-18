"use strict";

// Client-facing decline emails sent only when DECLINE_EMAIL_ENABLED=true.
// Michael approved this copy on 2026-12-18 [D17] (Templates A and B in
// docs/michael-email-copy-review.md §3). Conflict declines use the same
// neutral general template so the email never discloses a conflict.

const { escapeHtml } = require("./html");
const { SIGN_OFF_TEXT, SIGN_OFF_HTML } = require("./lead-ack");

const SF_BAR_LRIS_URL = "https://www.sfbar.org/lris/";
const SF_BAR_LRIS_PHONE = "(415) 989-1616";

const DECLINE_REASONS = {
  "outside-practice-area": {
    value: "outside-practice-area",
    label: "Outside practice area",
    stage: "Not a Fit",
    closedReason: "Outside practice area",
    variant: "outside-practice-area",
    defaultReferral: true,
    sendsEmail: true,
  },
  "not-a-fit": {
    value: "not-a-fit",
    label: "Not a fit",
    stage: "Not a Fit",
    closedReason: "Not a fit",
    variant: "general",
    defaultReferral: true,
    sendsEmail: true,
  },
  "at-capacity": {
    value: "at-capacity",
    label: "At capacity",
    stage: "Declined",
    closedReason: "At capacity",
    variant: "general",
    defaultReferral: true,
    sendsEmail: true,
  },
  conflict: {
    value: "conflict",
    label: "Conflict of interest",
    stage: "Declined",
    closedReason: "Conflict",
    variant: "general",
    defaultReferral: true,
    sendsEmail: true,
  },
  silent: {
    value: "silent",
    label: "Close silently (no email)",
    stage: "Declined",
    closedReason: "Closed silently",
    variant: null,
    defaultReferral: false,
    sendsEmail: false,
  },
};

const OPENING_BY_VARIANT = {
  general:
    "Thank you for contacting Lehr Law. Michael reviewed your request and is not able to take on this matter.",
  "outside-practice-area":
    "Thank you for contacting Lehr Law. Michael's practice is focused on California estate planning, trust administration, and probate, so he is not able to assist with this matter.",
};

const LINK_SENT_NOTE =
  "Please disregard the scheduling link sent to you earlier.";

const DEADLINE_NOTE =
  "Because legal deadlines can apply to estate and probate matters, please do not wait to speak with another attorney if you need legal help.";

const NO_RELATIONSHIP_NOTE =
  "This message does not create an attorney-client relationship, and Michael has not given legal advice on your situation.";

/**
 * Builds the subject, plain-text, and HTML body for a decline email.
 * Returns null for silent closures.
 */
function buildDeclineEmail({
  firstName,
  reason,
  includeReferral = false,
  linkSent = false,
}) {
  const config = Object.hasOwn(DECLINE_REASONS, reason)
    ? DECLINE_REASONS[reason]
    : null;
  if (!config) {
    throw new Error(`Unknown decline reason: ${reason}`);
  }
  if (!config.sendsEmail) return null;

  const opening = OPENING_BY_VARIANT[config.variant];
  // Calendly cannot withdraw a link already sent, so the client is asked
  // not to use it.
  const linkNote = linkSent ? LINK_SENT_NOTE : "";
  const greeting = firstName ? `Hello ${firstName},` : "Hello,";

  const referralText = includeReferral
    ? `If you are looking for another California attorney, the Bar Association of San Francisco runs a Lawyer Referral and Information Service. You can reach them at ${SF_BAR_LRIS_PHONE} or ${SF_BAR_LRIS_URL}.`
    : "";

  const textParagraphs = [
    greeting,
    opening,
    ...(linkNote ? [linkNote] : []),
    ...(referralText ? [referralText] : []),
    DEADLINE_NOTE,
    NO_RELATIONSHIP_NOTE,
    SIGN_OFF_TEXT,
  ];
  const text = textParagraphs.join("\n\n");

  const referralHtml = includeReferral
    ? `\n  <p>\n    If you are looking for another California attorney, the Bar Association of\n    San Francisco runs a Lawyer Referral and Information Service. You can reach\n    them at ${escapeHtml(SF_BAR_LRIS_PHONE)} or\n    <a href="${SF_BAR_LRIS_URL}" style="color:#0b1d33">${SF_BAR_LRIS_URL}</a>.\n  </p>`
    : "";

  const html = `
<div style="font-family:sans-serif;max-width:600px;margin:0 auto;color:#0b1d33">
  <p>${escapeHtml(greeting)}</p>
  <p>${escapeHtml(opening)}</p>${linkNote ? `\n  <p>${escapeHtml(linkNote)}</p>` : ""}${referralHtml}
  <p>${escapeHtml(DEADLINE_NOTE)}</p>
  <p style="font-size:13px;color:#6b6559">
    ${escapeHtml(NO_RELATIONSHIP_NOTE)}
  </p>
  <p style="margin-top:24px;font-size:12px;color:#9a9088">
    ${SIGN_OFF_HTML}
  </p>
</div>`;

  return {
    subject: "Your inquiry to Michael Lehr",
    text,
    html,
  };
}

module.exports = {
  DECLINE_REASONS,
  SF_BAR_LRIS_URL,
  SF_BAR_LRIS_PHONE,
  buildDeclineEmail,
};
