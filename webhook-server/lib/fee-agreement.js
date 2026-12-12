"use strict";

// Fee agreement drafts (docs/superpowers/specs/2026-12-12-fee-agreement-drafts-design.md).
//
// Turns a Client Pipeline item into the values for Michael's fee agreement
// template, fills the template, and builds the emails that go to Michael.
// Nothing here talks to a client: v1 only drafts. Michael reviews the draft
// and sends it from Clio himself.
//
// The template's wording is Michael's legal text and lives in SharePoint, not
// in this repo. This module only supplies the tags listed in
// docs/fee-agreement-template.md.

const PizZip = require("pizzip");
const Docxtemplater = require("docxtemplater");
const { escapeHtml, safeHttpsUrl, singleLine } = require("./html");

// Bus. & Prof. Code § 6148(a) requires a written agreement once total expense
// to the client is foreseeably over $1,000, and Rule 1.15(b)(2) requires a
// client-signed writing to put an advance flat fee over $1,000 in the
// operating account. Both thresholds are the same figure.
const WRITING_THRESHOLD_CENTS = 100_000;

const TIME_ZONE = "America/Los_Angeles";

// "$3,795.00", "3795", 3795 → 379500. Returns null for anything that is not
// a positive amount, so a blank or mistyped column reads as missing.
function toCents(value) {
  if (value === null || value === undefined || value === "") return null;
  const n =
    typeof value === "number"
      ? value
      : Number(String(value).replace(/[$,\s]/g, ""));
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100);
}

function formatUsd(cents) {
  return (cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  });
}

// Half now, the rest on delivery, in whole dollars, with the odd dollar on
// the second payment: $3,795 → $1,897 + $1,898, matching how Michael's
// current agreements split the couple's fee.
function splitInstallments(totalCents, firstCents) {
  const first =
    firstCents === null || firstCents === undefined
      ? Math.floor(totalCents / 200) * 100
      : firstCents;
  return { first, second: totalCents - first };
}

function formatLongDate(date) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date);
}

function isoDate(date) {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(date);
}

function fullName(first, last) {
  return `${(first || "").trim()} ${(last || "").trim()}`.trim();
}

// The names problems and warnings use for the fee fields. The defaults are
// the Client Pipeline column names; the web form passes its own labels.
const PIPELINE_LABELS = {
  fee: "FeeQuoted",
  firstInstallment: "FeeFirstInstallment",
  jointEmail: "the joint client (AlternateEmail)",
};

// Reads the pipeline item and returns the template values, or the reasons it
// cannot. `problems` block the draft; `warnings` go into Michael's email.
function buildFeeAgreementData(
  fields,
  { now = new Date(), labels = PIPELINE_LABELS } = {},
) {
  const f = fields || {};
  const L = { ...PIPELINE_LABELS, ...labels };
  const problems = [];
  const warnings = [];

  const client1Name = fullName(f.FirstName, f.LastName);
  if (!f.FirstName || !f.LastName) {
    problems.push("First name and last name are both required.");
  }
  const client1Email = f.Email && String(f.Email).includes("@") ? f.Email : "";
  if (!client1Email) problems.push("Email is missing.");

  const client2Name = fullName(f.JointClientFirstName, f.JointClientLastName);
  const isJoint = Boolean(client2Name);
  if (isJoint && (!f.JointClientFirstName || !f.JointClientLastName)) {
    problems.push(
      "Joint client: first name and last name are both required, or leave both blank for a single client.",
    );
  }
  const client2Email =
    isJoint && f.AlternateEmail && String(f.AlternateEmail).includes("@")
      ? f.AlternateEmail
      : "";
  if (isJoint && !client2Email) {
    warnings.push(
      `No email for ${L.jointEmail}. Each signer needs their own email to sign in Clio.`,
    );
  }

  const feeCents = toCents(f.FeeQuoted);
  if (feeCents === null) problems.push(`${L.fee} is missing or not a number.`);

  let firstCents = null;
  if (
    f.FeeFirstInstallment !== null &&
    f.FeeFirstInstallment !== undefined &&
    f.FeeFirstInstallment !== ""
  ) {
    firstCents = toCents(f.FeeFirstInstallment);
    if (firstCents === null) {
      problems.push(`${L.firstInstallment} is not a positive number.`);
    }
  }
  if (feeCents !== null && firstCents !== null && firstCents > feeCents) {
    problems.push(`${L.firstInstallment} is larger than ${L.fee}.`);
  }

  const productLabel = f.DesiredProductLabel || "";
  const productCode = f.DesiredProductCode || "";
  if (!productLabel || productCode === "NOT_SURE_OTHER") {
    warnings.push(
      "The product is not set to a specific service, so check the scope section by hand.",
    );
  }
  // Michael's current templates list the trust package's documents as
  // checkboxes; only that product ticks them.
  const trustPackage = productCode === "TRUST_PACKAGE";
  if (productLabel && productCode !== "NOT_SURE_OTHER" && !trustPackage) {
    warnings.push(
      `The scope checkboxes are ticked only for the Complete Living Trust Package. For ${productLabel}, tick the right boxes by hand and check the scope section.`,
    );
  }

  const operatingAccount = f.FeeOperatingAccount === true;

  if (problems.length > 0) return { ok: false, problems, warnings };

  const { first, second } = splitInstallments(feeCents, firstCents);
  if (operatingAccount && feeCents > WRITING_THRESHOLD_CENTS) {
    warnings.push(
      "Operating account chosen for a fee over $1,000: Rule 1.15(b)(2) needs the client's agreement and both disclosures in the writing they sign.",
    );
  }

  const data = {
    client1_name: client1Name,
    client1_name_upper: client1Name.toUpperCase(),
    client1_email: client1Email,
    client2_name: client2Name,
    client2_name_upper: client2Name.toUpperCase(),
    client2_email: client2Email,
    client_names: isJoint ? `${client1Name} and ${client2Name}` : client1Name,
    client_names_upper: (isJoint
      ? `${client1Name} and ${client2Name}`
      : client1Name
    ).toUpperCase(),
    joint: isJoint,
    single: !isJoint,
    product_label: productLabel,
    product_code: productCode,
    trust_package: trustPackage,
    flat_fee: formatUsd(feeCents),
    installment_1: formatUsd(first),
    installment_2: formatUsd(second),
    two_installments: second > 0,
    one_payment: second === 0,
    operating_account: operatingAccount,
    trust_account: !operatingAccount,
    agreement_date: formatLongDate(now),
  };
  return { ok: true, data, warnings, feeCents };
}

class FeeTemplateError extends Error {}

// Fills the .docx template. A tag in the template that this module does not
// supply is a template mistake (a typo, or a tag from an older version), so
// it fails the draft rather than leaving a silent blank in a legal document.
function renderFeeAgreement(templateBuffer, data) {
  const unknownTags = new Set();
  let doc;
  try {
    doc = new Docxtemplater(new PizZip(templateBuffer), {
      paragraphLoop: true,
      linebreaks: true,
      errorLogging: false,
      nullGetter(part) {
        if (part.value) unknownTags.add(part.value);
        return "";
      },
    });
    doc.render(data);
  } catch (err) {
    const subErrors =
      err && err.properties && Array.isArray(err.properties.errors)
        ? err.properties.errors
        : [err];
    const reasons = subErrors
      .map((e) =>
        e && e.properties && e.properties.explanation
          ? e.properties.explanation
          : String((e && e.message) || e),
      )
      .join("; ");
    throw new FeeTemplateError(`The template could not be filled: ${reasons}`);
  }
  if (unknownTags.size > 0) {
    throw new FeeTemplateError(
      `The template uses tags this service does not fill: ${[...unknownTags].join(", ")}`,
    );
  }
  return doc.toBuffer();
}

// SharePoint refuses " * : < > ? / \ | and leading or trailing dots and
// spaces in file names; # and % are allowed but break some links.
function safeFileSegment(text) {
  return String(text)
    .replace(/["*:<>?/\\|#%]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+|\.+$/g, "");
}

function draftBaseName(fields, now = new Date()) {
  const who =
    safeFileSegment(
      [fields.LastName, fields.FirstName].filter(Boolean).join(", "),
    ) || "Client";
  return `${who} - Fee Agreement DRAFT ${isoDate(now)}`;
}

// What Michael checks before sending. Each line names the rule it comes
// from so the checklist can be traced back, not just followed.
function reviewChecklist(data) {
  const lines = [
    "Names and emails: the names come from the request form, so confirm each client's full legal name.",
    "B&P Code § 6148(a): the agreement states the basis of compensation (flat fee, installments, hourly rate for anything outside scope), the general nature of the services (does the scope table match this matter?), and what you and the client are each responsible for.",
    `Fee: ${data.flat_fee}${data.two_installments ? `, paid ${data.installment_1} on signing and ${data.installment_2} on delivery` : ", paid in full on signing"}.`,
    data.operating_account
      ? "Rule 1.15(b): operating account. The agreement must tell the client they can require the fee to be held in trust until earned, and that unearned fees are refunded. Over $1,000 this must be in the writing the client signs."
      : "Rule 1.15(b): trust account. Advance fee payments go to the client trust account until earned.",
    "Rule 1.4.2: if you do not carry malpractice insurance, the agreement must say so.",
    "Civ. Code § 1633.5(b): the agreement includes the client's consent to sign electronically.",
  ];
  if (data.joint) {
    lines.push(
      "Joint clients: the joint-representation section and each client's informed written consent are included.",
    );
  }
  lines.push(
    "B&P Code § 6148(a): once both of you have signed, the client gets a copy signed by both. Clio e-signature sends it automatically.",
  );
  return lines;
}

function listHtml(lines) {
  return `<ul>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>`;
}

function linkHtml(url, label) {
  const safe = safeHttpsUrl(url);
  return safe
    ? `<a href="${escapeHtml(safe)}">${escapeHtml(label)}</a>`
    : escapeHtml(label);
}

function buildDraftReadyEmail({
  name,
  data,
  warnings,
  docxUrl,
  pdfUrl,
  pdfFailed,
  pipelineUrl,
}) {
  const checklist = reviewChecklist(data);
  const subject = singleLine(
    `[Pipeline] Fee agreement draft ready to review: ${name}`,
  );
  const steps = [
    "Open the Word draft and read it through. Edit it there if anything needs changing.",
    pdfFailed
      ? "Save it as PDF from Word. The automatic PDF copy could not be made."
      : "If you edited the Word draft, save it as PDF again. Otherwise use the PDF copy.",
    "Upload the PDF to the client's matter in Clio and send it with Clio e-signature, adding yourself as a signer.",
    'Set the pipeline item\'s Stage to "Fee Agreement Sent".',
  ];
  const text = [
    `A fee agreement draft is ready for ${name}. Nothing has been sent to the client.`,
    ``,
    `Word draft: ${docxUrl || "(link unavailable)"}`,
    `PDF copy: ${pdfFailed ? "not created" : pdfUrl || "(link unavailable)"}`,
    ``,
    ...(warnings.length
      ? ["Check first:", ...warnings.map((w) => `- ${w}`), ``]
      : []),
    `Before sending:`,
    ...checklist.map((c) => `- ${c}`),
    ``,
    `Next steps:`,
    ...steps.map((s, i) => `${i + 1}. ${s}`),
    ``,
    `Pipeline item: ${pipelineUrl || "(link unavailable)"}`,
  ].join("\n");
  const html = [
    `<p>A fee agreement draft is ready for ${escapeHtml(name)}. Nothing has been sent to the client.</p>`,
    `<p>${linkHtml(docxUrl, "Word draft")}${pdfFailed ? " · PDF copy not created" : ` · ${linkHtml(pdfUrl, "PDF copy")}`}</p>`,
    warnings.length
      ? `<p><strong>Check first:</strong></p>${listHtml(warnings)}`
      : "",
    `<p><strong>Before sending:</strong></p>${listHtml(checklist)}`,
    `<p><strong>Next steps:</strong></p><ol>${steps.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}</ol>`,
    `<p>${linkHtml(pipelineUrl, "Pipeline item")}</p>`,
  ].join("");
  return { subject, text, html };
}

function buildMissingFieldsEmail({ name, problems, pipelineUrl }) {
  const subject = singleLine(
    `[Pipeline] Fee agreement not drafted yet: ${name}`,
  );
  const text = [
    `The fee agreement for ${name} was not drafted because the pipeline item is missing information:`,
    ``,
    ...problems.map((p) => `- ${p}`),
    ``,
    `Fill these in on the pipeline item. The draft is made automatically once they are saved; you do not need to change the Stage again.`,
    ``,
    `Pipeline item: ${pipelineUrl || "(link unavailable)"}`,
  ].join("\n");
  const html = [
    `<p>The fee agreement for ${escapeHtml(name)} was not drafted because the pipeline item is missing information:</p>`,
    listHtml(problems),
    `<p>Fill these in on the pipeline item. The draft is made automatically once they are saved; you do not need to change the Stage again.</p>`,
    `<p>${linkHtml(pipelineUrl, "Pipeline item")}</p>`,
  ].join("");
  return { subject, text, html };
}

function buildManualDraftEmail({ name, pipelineUrl }) {
  const subject = singleLine(`[Pipeline] Fee agreement to draft: ${name}`);
  const text = [
    `${name} moved to "Fee Agreement Draft". Automatic drafting is not switched on, so draft the agreement by hand from your template.`,
    ``,
    `When it is ready, send it from Clio and set the Stage to "Fee Agreement Sent".`,
    ``,
    `Pipeline item: ${pipelineUrl || "(link unavailable)"}`,
  ].join("\n");
  const html = [
    `<p>${escapeHtml(name)} moved to "Fee Agreement Draft". Automatic drafting is not switched on, so draft the agreement by hand from your template.</p>`,
    `<p>When it is ready, send it from Clio and set the Stage to "Fee Agreement Sent".</p>`,
    `<p>${linkHtml(pipelineUrl, "Pipeline item")}</p>`,
  ].join("");
  return { subject, text, html };
}

module.exports = {
  buildFeeAgreementData,
  renderFeeAgreement,
  FeeTemplateError,
  draftBaseName,
  reviewChecklist,
  buildDraftReadyEmail,
  buildMissingFieldsEmail,
  buildManualDraftEmail,
  splitInstallments,
  toCents,
  formatUsd,
  WRITING_THRESHOLD_CENTS,
};
