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
    meetingFormat: text(f.meetingFormat),
    leadSource: text(f.leadSource),
    notes: text(f.notes),
    formSource: text(f.form_source),
    contractVersion: text(f.contract_version),
    page: text(f.page),
  };
}

// The questionnaire (not the consultation request) posts here. Only two
// answers are read: the hidden lead_id that correlates the submission to its
// Client Pipeline row, and the email address as a fallback when it is absent.
// The answers themselves are deliberately not read, parsed or stored.
function normalizeIntakeSubmission(rawRequest) {
  const f = indexByName(rawRequest);
  const rawId = text(f.lead_id);
  // Only a plain positive integer is accepted. The id reaches Graph as a
  // list item path segment, and the client can edit it in the link.
  const leadId = /^\d+$/.test(rawId) ? Number(rawId) : null;
  return { leadId: leadId || null, email: text(f.emailaddress) };
}

// The route checks the posted formID against INTAKE_FORM_URL rather than a
// second environment variable. That link has already changed once
// (263358336012049 to 263405479823060); a copy of the id kept alongside it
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
