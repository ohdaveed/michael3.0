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

module.exports = { normalizeJotformSubmission };
