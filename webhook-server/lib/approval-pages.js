"use strict";

// HTML for the one-click approval flow: the confirmation and result pages
// Michael sees after clicking Approve, and the block in his new-lead email
// that carries the Approve link (or says what happened instead).
//
// The confirmation page shows the client's name and service only, not the
// email address, to keep what an approval link reveals to a minimum.

const { escapeHtml } = require("./html");
const { DECLINE_REASONS } = require("./decline-email");

function page(title, body) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)} — Lehr Law</title>
<style>
  body { font-family: sans-serif; max-width: 520px; margin: 48px auto; padding: 0 16px; color: #0b1d33; }
  button { padding: 12px 20px; background: #0b1d33; color: #fff; border: 0; border-radius: 4px; font-size: 16px; cursor: pointer; }
  .muted { color: #6b6559; font-size: 14px; }
  .reason-list { margin: 16px 0; padding: 0; list-style: none; }
  .reason-list li { margin: 8px 0; }
  label { cursor: pointer; }
</style>
</head>
<body>
<h1>${escapeHtml(title)}</h1>
${body}
</body>
</html>
`;
}

function renderConfirmPage({ lead, action }) {
  const name = `${lead.firstName} ${lead.lastName}`.trim() || "this client";
  const service = lead.service ? ` about ${escapeHtml(lead.service)}` : "";
  return page(
    "Send booking link?",
    `<p>Send ${escapeHtml(name)} a single-use link to book a consultation${service}?</p>
<form method="post" action="${escapeHtml(action)}">
  <button type="submit">Send booking link</button>
</form>
<p class="muted">The client can use the link once. Nothing is sent until you press the button.</p>`,
  );
}

function renderDeclineConfirmPage({
  lead,
  action,
  emailEnabled,
  linkNote = "",
}) {
  const name = `${lead.firstName} ${lead.lastName}`.trim() || "this client";
  const service = lead.service ? ` (${escapeHtml(lead.service)})` : "";
  const radios = Object.values(DECLINE_REASONS)
    .map(
      (r) =>
        `<li><label><input type="radio" name="reason" value="${escapeHtml(r.value)}" required> ${escapeHtml(r.label)}</label></li>`,
    )
    .join("\n    ");
  const referralHtml = emailEnabled
    ? `\n  <p><label><input type="checkbox" name="includeReferral" value="1" checked> Include Bar Association of San Francisco referral (on non-silent emails)</label></p>`
    : `\n  <p class="muted">Automatic decline emails are off. Submitting closes this item in SharePoint without emailing the client.</p>`;
  return page(
    "Decline this request?",
    `<p>Close the inquiry from ${escapeHtml(name)}${service}?</p>
<form method="post" action="${escapeHtml(action)}">
  <ul class="reason-list">
    ${radios}
  </ul>${referralHtml}
  <button type="submit">Confirm decline</button>
</form>
${linkNote ? `<p>${escapeHtml(linkNote)}</p>\n` : ""}<p class="muted">Nothing changes until you press the button.</p>`,
  );
}

function renderResultPage({ title, message }) {
  return page(title, `<p>${escapeHtml(message)}</p>`);
}

// Lines for the plain-text body and a block for the HTML body of Michael's
// new-lead email. `auto` is the result of an automatic send, when the
// trust-package rule applied.
function buildApprovalNotice({
  approveUrl = null,
  declineUrl = null,
  auto = null,
}) {
  // Decline stays offered after an automatic send, since a conflict can
  // surface after the link has gone out (audit #242); only an item that has
  // moved on loses it.
  const effectiveDeclineUrl =
    auto !== null && auto.status === "wrong-stage" ? null : declineUrl;

  const lines = [];
  if (auto && auto.status === "sent") {
    lines.push(
      "Booking link sent automatically (Complete Living Trust Package only).",
    );
  } else if (auto && auto.status === "already-sent") {
    lines.push(`Booking link was already sent on ${auto.sentAt}.`);
  } else if (auto && auto.status === "wrong-stage") {
    lines.push(
      `Booking link not sent: this client's pipeline item is already at "${auto.lead.stage}". Send one by hand if it is needed.`,
    );
  } else {
    if (auto) {
      lines.push("[ALERT] The booking link could not be sent automatically.");
    }
    if (approveUrl) {
      lines.push(`Approve and send a booking link: ${approveUrl}`);
    } else if (!effectiveDeclineUrl) {
      lines.push(
        "No single pipeline item for this request: send the booking link by hand.",
      );
    }
  }
  if (effectiveDeclineUrl) {
    lines.push(`Decline / Not a fit: ${effectiveDeclineUrl}`);
  }

  const approveBtnHtml = approveUrl
    ? `<a href="${escapeHtml(approveUrl)}" style="display:inline-block;padding:10px 16px;background:#0b1d33;color:#ffffff;text-decoration:none;border-radius:4px">Approve and send booking link</a>`
    : "";
  const declineMargin = approveUrl ? "margin-left:10px;" : "";
  const declineBtnHtml = effectiveDeclineUrl
    ? `<a href="${escapeHtml(effectiveDeclineUrl)}" style="display:inline-block;${declineMargin}padding:9px 15px;border:1px solid #6b6559;color:#6b6559;text-decoration:none;border-radius:4px">Decline / Not a fit</a>`
    : "";

  const htmlParts = [];
  let buttonsAdded = false;
  for (const line of lines) {
    const isApprove = approveUrl && line.endsWith(approveUrl);
    const isDecline = effectiveDeclineUrl && line.endsWith(effectiveDeclineUrl);
    if (isApprove || isDecline) {
      if (!buttonsAdded) {
        htmlParts.push(`${approveBtnHtml}${declineBtnHtml}`);
        buttonsAdded = true;
      }
    } else {
      htmlParts.push(escapeHtml(line));
    }
  }

  const html = `
  <div style="margin-top:20px;padding:16px;border:1px solid #c5a55a">
    ${htmlParts.join("<br/><br/>\n    ")}
  </div>`;

  return { text: lines, html };
}

// One-time page at the end of the Clio authorization (GET /oauth/clio/callback).
// It shows the refresh token once so it can be pasted into Railway; the
// service keeps no copy. Served no-store, like the approval pages.
function renderClioTokenPage({ refreshToken }) {
  return page(
    "Clio connected",
    `<p>Copy this value into Railway as <strong>CLIO_REFRESH_TOKEN</strong> on the webhook-server service, then close this tab.</p>
<p><code style="display:block;word-break:break-all;padding:12px;background:#f3f1ec">${escapeHtml(refreshToken)}</code></p>
<p class="muted">It does not expire. Treat it like a password: don't email or save it anywhere else. Revoking the app in Clio's settings cancels it. Once the variable is set and the service restarts, this page switches off.</p>`,
  );
}

module.exports = {
  renderClioTokenPage,
  renderConfirmPage,
  renderDeclineConfirmPage,
  renderResultPage,
  buildApprovalNotice,
};
