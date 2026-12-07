"use strict";

// HTML for the one-click approval flow: the confirmation and result pages
// Michael sees after clicking Approve, and the block in his new-lead email
// that carries the Approve link (or says what happened instead).
//
// The confirmation page shows the client's name and service only, not the
// email address, to keep what an approval link reveals to a minimum.

const { escapeHtml } = require("./html");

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

function renderResultPage({ title, message }) {
  return page(title, `<p>${escapeHtml(message)}</p>`);
}

// Lines for the plain-text body and a block for the HTML body of Michael's
// new-lead email. `auto` is the result of an automatic send, when the
// trust-package rule applied.
function buildApprovalNotice({ approveUrl, auto = null }) {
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
    } else {
      lines.push(
        "No single pipeline item for this request: send the booking link by hand.",
      );
    }
  }

  const htmlLines = lines.map((line) => {
    if (approveUrl && line.endsWith(approveUrl)) {
      return `<a href="${escapeHtml(approveUrl)}" style="display:inline-block;padding:10px 16px;background:#0b1d33;color:#ffffff;text-decoration:none;border-radius:4px">Approve and send booking link</a>`;
    }
    return escapeHtml(line);
  });
  const html = `
  <div style="margin-top:20px;padding:16px;border:1px solid #c5a55a">
    ${htmlLines.join("<br/><br/>\n    ")}
  </div>`;

  return { text: lines, html };
}

module.exports = { renderConfirmPage, renderResultPage, buildApprovalNotice };
