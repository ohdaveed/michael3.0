const test = require("node:test");
const assert = require("node:assert/strict");
const {
  normalizeJotformSubmission,
  normalizeIntakeSubmission,
  formIdFromUrl,
} = require("./jotform");
const fixture = require("./fixtures/jotform-raw-request.json");
const contract = require("../product-contract.json");

test("maps the fixture to normalized fields", () => {
  const out = normalizeJotformSubmission(fixture);
  assert.deepEqual(out, {
    firstName: "Test",
    lastName: "Person",
    email: "test.person@example.invalid",
    phone: "(415) 555-0100",
    serviceLabels: ["Will Only", "Something not in the contract"],
    service: "Will Only",
    spouseName: "Sample Spouse",
    leadSource: "Website - Consultation Form",
    howHeard: "Search engine",
    notes: "Fake note for testing.",
    formSource: "lehr-law-contact",
    contractVersion: "2",
    page: "contact",
  });
  assert.ok(contract.products.some((p) => p.label === out.service));
});

test("matches keys by unique-name suffix regardless of qid", () => {
  assert.equal(
    normalizeJotformSubmission({ q99_email: "x@y.z" }).email,
    "x@y.z",
  );
});

test("service falls back to (not specified) when no label is in the contract", () => {
  const out = normalizeJotformSubmission({ q1_services: ["Something new"] });
  assert.equal(out.service, "(not specified)");
  assert.deepEqual(out.serviceLabels, ["Something new"]);
});

test("accepts services as a newline-joined string and phone as a string", () => {
  const out = normalizeJotformSubmission({
    q1_services: "Trust Amendment\nWill Only",
    q2_phoneNumber: "415-555-0100",
  });
  assert.deepEqual(out.serviceLabels, ["Trust Amendment", "Will Only"]);
  assert.equal(out.service, "Trust Amendment");
  assert.equal(out.phone, "415-555-0100");
});

test("missing optional fields become empty strings", () => {
  const out = normalizeJotformSubmission({});
  assert.equal(out.spouseName, "");
  assert.equal(out.phone, "");
  assert.deepEqual(out.serviceLabels, []);
});

// --- questionnaire submissions (/webhooks/jotform-intake) ---

test("normalizeIntakeSubmission reads the lead token and email verbatim", () => {
  const out = normalizeIntakeSubmission({
    q7_lead_id: " 42.1800000000.abc ",
    q3_emailaddress: " a@b.com ",
  });
  assert.deepEqual(out, { leadToken: "42.1800000000.abc", email: "a@b.com" });
});

test("normalizeIntakeSubmission reads none of the questionnaire answers", () => {
  const out = normalizeIntakeSubmission({
    q7_lead_id: "42.1.a",
    q9_grossestate: "4200000",
    q11_beneficiaries: "Jane Doe, John Doe",
  });
  assert.deepEqual(Object.keys(out).sort(), ["email", "leadToken"]);
});

test("normalizeIntakeSubmission tolerates a payload with neither field", () => {
  assert.deepEqual(normalizeIntakeSubmission({}), { leadToken: "", email: "" });
  assert.deepEqual(normalizeIntakeSubmission(null), {
    leadToken: "",
    email: "",
  });
});

test("formIdFromUrl reads the id out of a questionnaire link", () => {
  assert.equal(
    formIdFromUrl("https://form.jotform.com/263405479823060"),
    "263405479823060",
  );
  assert.equal(formIdFromUrl("not a url"), "");
  assert.equal(formIdFromUrl(""), "");
});
