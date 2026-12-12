"use strict";

// The fee agreement form at /fee-agreement: Michael types the client's
// details and gets the filled Word draft back as a download, without going
// through the Client Pipeline in SharePoint. Same template and same rules as
// the "Fee Agreement Draft" stage (lib/fee-agreement.js). Nothing is sent to
// anyone and nothing is saved: the draft goes only to the browser that asked.
//
// The page is behind HTTP Basic Auth. Everything here that touches the
// password is constant-time, and nothing logs the user name.

const crypto = require("crypto");
const { escapeHtml } = require("./html");

const REALM = "Fee agreement drafts";

// A short password behind Basic Auth on a public URL is guessable; the rate
// limiter slows guessing but does not stop it. The page stays off unless the
// password is at least this long.
const MIN_PASSWORD_LENGTH = 16;

const FORM_LABELS = {
  fee: "Flat fee",
  firstInstallment: "First installment",
  jointEmail: "the second client",
};

// "Basic dXNlcjpwYXNz" → { user, pass }, or null for anything else.
function parseBasicAuth(header) {
  const match = /^Basic\s+([A-Za-z0-9+/=]+)\s*$/i.exec(String(header || ""));
  if (!match) return null;
  const decoded = Buffer.from(match[1], "base64").toString("utf8");
  const colon = decoded.indexOf(":");
  if (colon < 0) return null;
  return { user: decoded.slice(0, colon), pass: decoded.slice(colon + 1) };
}

// Hashing both sides first gives timingSafeEqual equal-length inputs, so the
// comparison time says nothing about the length of either value.
function sameSecret(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function checkBasicAuth(header, { user, password }) {
  const creds = parseBasicAuth(header);
  if (!creds) return false;
  // Both comparisons always run, so a right user name with a wrong password
  // takes as long as a wrong user name.
  const userOk = sameSecret(creds.user, user);
  const passOk = sameSecret(creds.pass, password);
  return userOk && passOk;
}

function isConfigured({ user, password, templateSingle, templateJoint }) {
  return Boolean(
    user &&
    password &&
    password.length >= MIN_PASSWORD_LENGTH &&
    templateSingle &&
    templateJoint,
  );
}

function text(body, key) {
  const v = body && body[key];
  return typeof v === "string" ? v.trim() : "";
}

// Form fields → the Client Pipeline field names buildFeeAgreementData reads,
// so the form and the pipeline stage fill the template the same way.
function formToFields(body, products) {
  const code = text(body, "product");
  const product = products.find((p) => p.code === code);
  return {
    FirstName: text(body, "firstName"),
    LastName: text(body, "lastName"),
    Email: text(body, "email"),
    JointClientFirstName: text(body, "jointFirstName"),
    JointClientLastName: text(body, "jointLastName"),
    AlternateEmail: text(body, "jointEmail"),
    DesiredProductCode: product ? product.code : "",
    DesiredProductLabel: product ? product.label : "",
    FeeQuoted: text(body, "fee"),
    FeeFirstInstallment: text(body, "firstInstallment"),
    FeeOperatingAccount: text(body, "operatingAccount") === "on",
  };
}

const STYLE = `
  body { font-family: sans-serif; max-width: 560px; margin: 48px auto; padding: 0 16px; color: #0b1d33; }
  fieldset { border: 1px solid #d8d2c4; border-radius: 4px; margin: 0 0 20px; padding: 12px 16px; }
  legend { font-weight: bold; padding: 0 4px; }
  label { display: block; margin: 10px 0 4px; }
  input[type=text], input[type=email], select { width: 100%; box-sizing: border-box; padding: 8px; font-size: 16px; border: 1px solid #8a8272; border-radius: 4px; }
  .check label { display: inline; }
  button { padding: 12px 20px; background: #0b1d33; color: #fff; border: 0; border-radius: 4px; font-size: 16px; cursor: pointer; }
  .muted { color: #6b6559; font-size: 14px; }
  .box { border-left: 4px solid #8a5a00; background: #fbf6ea; padding: 8px 16px; margin: 0 0 20px; }
  .box.error { border-color: #a12020; background: #fbeaea; }
`;

function field(label, name, value, { type = "text", hint = "" } = {}) {
  const id = `f-${name}`;
  const hintHtml = hint
    ? ` <span class="muted">${escapeHtml(hint)}</span>`
    : "";
  return `<label for="${id}">${escapeHtml(label)}${hintHtml}</label>
<input type="${type}" id="${id}" name="${name}" value="${escapeHtml(value)}" autocomplete="off">`;
}

function messageBox(title, lines, kind) {
  if (!lines || lines.length === 0) return "";
  const items = lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("");
  return `<div class="box${kind === "error" ? " error" : ""}" role="${kind === "error" ? "alert" : "status"}"><p><strong>${escapeHtml(title)}</strong></p><ul>${items}</ul></div>`;
}

// `values` is the submitted form body (or {} for a blank form). `warnings`,
// when present, are shown with a hidden `acknowledged` field so the next
// submit downloads the draft anyway.
function renderFeeAgreementForm({
  products,
  values = {},
  problems = [],
  warnings = [],
}) {
  const v = (k) => text(values, k);
  const selected = v("product");
  const options = [
    `<option value="">Choose a service</option>`,
    ...products.map(
      (p) =>
        `<option value="${escapeHtml(p.code)}"${p.code === selected ? " selected" : ""}>${escapeHtml(p.label)}</option>`,
    ),
  ].join("");
  const acknowledged =
    warnings.length > 0 && problems.length === 0
      ? `<input type="hidden" name="acknowledged" value="1">`
      : "";
  const button =
    warnings.length > 0 && problems.length === 0
      ? "Download the draft anyway"
      : "Download the draft";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Fee agreement draft — Lehr Law</title>
<style>${STYLE}</style>
</head>
<body>
<h1>Fee agreement draft</h1>
<p class="muted">Fills your fee agreement template and downloads it as a Word file. Nothing is sent to the client and nothing is saved here. Review the draft, then send it from Clio.</p>
${messageBox("Fix these before the draft can be made:", problems, "error")}
${messageBox("Check these, then download again:", warnings, "warning")}
<form method="post" action="/fee-agreement">
<fieldset>
<legend>Client</legend>
${field("First name", "firstName", v("firstName"))}
${field("Last name", "lastName", v("lastName"))}
${field("Email", "email", v("email"), { type: "email" })}
</fieldset>
<fieldset>
<legend>Second client</legend>
<p class="muted">Leave blank for a single client. Filled in, the joint template is used.</p>
${field("First name", "jointFirstName", v("jointFirstName"))}
${field("Last name", "jointLastName", v("jointLastName"))}
${field("Email", "jointEmail", v("jointEmail"), { type: "email" })}
</fieldset>
<fieldset>
<legend>Fee</legend>
<label for="f-product">Service</label>
<select id="f-product" name="product">${options}</select>
${field("Flat fee", "fee", v("fee"), { hint: "for example 3795" })}
${field("First installment", "firstInstallment", v("firstInstallment"), { hint: "optional; blank means half, in whole dollars" })}
<p class="check"><input type="checkbox" id="f-operatingAccount" name="operatingAccount"${v("operatingAccount") === "on" ? " checked" : ""}> <label for="f-operatingAccount">Deposit into the operating account (not trust)</label></p>
</fieldset>
${acknowledged}
<button type="submit">${button}</button>
</form>
</body>
</html>
`;
}

module.exports = {
  REALM,
  MIN_PASSWORD_LENGTH,
  FORM_LABELS,
  parseBasicAuth,
  checkBasicAuth,
  isConfigured,
  formToFields,
  renderFeeAgreementForm,
};
