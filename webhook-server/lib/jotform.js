const contract = require("../product-contract.json");

const NOT_SPECIFIED = "(not specified)";
const CONTRACT_LABELS = new Set(contract.products.map((p) => p.label));

// Jotform prefixes each key with q<id>_; the id changes when a question is
// reordered, so fields are matched on the unique name after the prefix.
function indexByName(rawRequest) {
  const byName = {};
  for (const [key, value] of Object.entries(rawRequest || {})) {
    const name = key.replace(/^q\d+_/, "");
    if (name !== key) byName[name] = value;
  }
  return byName;
}

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

function labels(value) {
  const list = Array.isArray(value) ? value : String(value ?? "").split("\n");
  return list.map(text).filter(Boolean);
}

function normalizeJotformSubmission(rawRequest) {
  const f = indexByName(rawRequest);
  const name = f.fullName && typeof f.fullName === "object" ? f.fullName : {};
  const phone = f.phoneNumber;
  const serviceLabels = labels(f.services);

  return {
    firstName: text(name.first),
    lastName: text(name.last),
    email: text(f.email),
    phone: phone && typeof phone === "object" ? text(phone.full) : text(phone),
    serviceLabels,
    service: serviceLabels.find((l) => CONTRACT_LABELS.has(l)) || NOT_SPECIFIED,
    spouseName: text(f.spouseName),
    leadSource: text(f.leadSource),
    howHeard: text(f.howHeard),
    notes: text(f.notes),
    formSource: text(f.form_source),
    contractVersion: text(f.contract_version),
    page: text(f.page),
  };
}

// The questionnaire (not the consultation request) posts here. Only two
// answers are read: the hidden lead_id correlating the submission to its
// Client Pipeline row, and the email address. The address is not a fallback
// for a missing or unverifiable token; intake-receipt.js accepts no other way
// of identifying a row, and uses the address only to check that the
// submission belongs to the row the token names. The answers themselves are
// deliberately not read, parsed or stored: this service has no use for the
// estate detail on the other 13 pages, and anything it does not hold it
// cannot leak or log.
//
// lead_id is returned verbatim. It is a signed token, and only
// intake-token.js may decide whether it is trustworthy.
function normalizeIntakeSubmission(rawRequest) {
  const f = indexByName(rawRequest);
  return { leadToken: text(f.lead_id), email: text(f.emailaddress) };
}

// The route checks the posted formID against INTAKE_FORM_URL rather than a
// second environment variable. That link has already changed once
// (263358336012049 to 263405479823060, then 263411472337050); a copy of the id kept alongside it
// would silently reject every submission after the next change.
function formIdFromUrl(url) {
  try {
    const match = new URL(String(url)).pathname.match(/(\d+)/);
    return match ? match[1] : "";
  } catch {
    return "";
  }
}

module.exports = {
  normalizeJotformSubmission,
  normalizeIntakeSubmission,
  formIdFromUrl,
};
