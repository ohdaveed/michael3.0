"use strict";

// Client-facing intake questionnaire invitation, sent when Michael moves a
// pipeline item to "Engaged (Accepted)" (stage-engine.js), after the client
// signs the fee agreement. The earlier emails ask leads to hold confidential
// details until Michael has agreed to represent them.
//
// Copy is DRAFT pending Michael's approval. The send is gated behind
// INTAKE_INVITE_ENABLED in server.js so deploying this code does not put
// unapproved copy in front of clients.

const { escapeHtml } = require("./html");
const { SIGN_OFF_TEXT, SIGN_OFF_HTML, plainLinkHtml } = require("./lead-ack");

// Jotform prefills a field from a query-string parameter named after the
// field's *unique name* (Form Builder → field Properties → Advanced).
// These must match the unique names set on the questionnaire's first page.
// Name and phone are Jotform's composite widgets, hence the bracket keys.
const PREFILL_PARAMS = {
  firstName: "fulllegal[first]",
  lastName: "fulllegal[last]",
  email: "emailaddress",
  phone: "cellphone[full]",
  // Hidden field, not client-visible: a SIGNED value (see intake-token.js)
  // correlating the submission back to its Client Pipeline row, so
  // /webhooks/jotform-intake can mark it received. A bare item ID here would
  // be editable by the client into somebody else's row. Add the field to the
  // form with this exact unique name.
  leadToken: "lead_id",
};

// The result carries the client's name, email and phone in its query
// string, so it must only ever be placed in the email to that same person.
// Never log it.
function buildIntakeInviteUrl(
  formUrl,
  { firstName, lastName, email, phone, leadToken },
) {
  const url = new URL(formUrl);
  const values = { firstName, lastName, email, phone, leadToken };
  for (const [key, param] of Object.entries(PREFILL_PARAMS)) {
    const value = values[key];
    if (value) url.searchParams.set(param, String(value).trim());
  }
  const qs = url.searchParams.toString().replace(/\+/g, "%20");
  url.search = qs ? `?${qs}` : "";
  return url.toString();
}

function buildIntakeInviteEmail({ firstName, intakeUrl, ssnUrl }) {
  const ssnText = ssnUrl
    ? [
        `Please do not send Social Security numbers by email. Enter them in`,
        `this separate encrypted form instead: ${ssnUrl}`,
      ]
    : [
        `Please do not send Social Security numbers by email. Michael will`,
        `ask for them separately, through an encrypted form.`,
      ];
  const greeting = firstName ? `Hello ${firstName},` : "Hello,";
  const subject = "Your estate planning questionnaire from Michael Lehr";

  const text = [
    greeting,
    ``,
    `Thank you for choosing to work with Michael. Now that your fee agreement`,
    `is signed, the next step is an online questionnaire about your family,`,
    `assets, and wishes. It takes about 20-30 minutes, and you can save your`,
    `progress and come back to it.`,
    ``,
    `Start here: ${intakeUrl}`,
    ``,
    `Only the questions that apply to you will appear, and approximate`,
    `numbers are fine.`,
    ``,
    `When you submit it, Michael will go over your answers with you before`,
    `he starts drafting.`,
    ``,
    ...ssnText,
    ``,
    SIGN_OFF_TEXT,
  ].join("\n");

  const html = `
<div style="font-family:sans-serif;max-width:600px;margin:0 auto;color:#0b1d33">
  <h2 style="color:#0b1d33">Your estate planning questionnaire</h2>
  <p>${escapeHtml(greeting)}</p>
  <p>
    Thank you for choosing to work with Michael. Now that your fee agreement
    is signed, the next step is an online questionnaire about your family,
    assets, and wishes. It takes about 20&ndash;30 minutes, and you can save
    your progress and come back to it.
  </p>
  <div style="margin:24px 0;padding:16px;background:#f5f0e8;border-left:3px solid #c5a55a">
    <a href="${escapeHtml(intakeUrl)}" style="color:#0b1d33;font-weight:600">Start your questionnaire</a>
  </div>
  ${plainLinkHtml(intakeUrl)}
  <p style="font-size:13px;color:#6b6559">
    Only the questions that apply to you will appear, and approximate numbers
    are fine.
  </p>
  <p>
    When you submit it, Michael will go over your answers with you before he
    starts drafting.
  </p>
  ${
    ssnUrl
      ? `<p>
    Please do not send Social Security numbers by email. Enter them in this
    separate encrypted form instead:
    <a href="${escapeHtml(ssnUrl)}" style="color:#0b1d33;font-weight:600">Enter Social Security numbers (encrypted form)</a>
  </p>`
      : `<p style="font-size:13px;color:#6b6559">
    Please do not send Social Security numbers by email. Michael will ask for
    them separately, through an encrypted form.
  </p>`
  }
  <p style="margin-top:24px;font-size:12px;color:#9a9088">
    ${SIGN_OFF_HTML}
  </p>
</div>`;

  return { subject, text, html };
}

module.exports = { buildIntakeInviteUrl, buildIntakeInviteEmail };
