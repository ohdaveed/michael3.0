"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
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
} = require("./fee-agreement");
const { makeDocx, docxParagraphs } = require("./fixtures/make-docx");

// Noon UTC is 4 AM in San Francisco, so the date is the same in both zones.
const NOW = new Date("2026-12-12T12:00:00Z");

const SINGLE = {
  FirstName: "Jane",
  LastName: "Doe",
  Email: "jane@example.com",
  DesiredProductCode: "TRUST_PACKAGE",
  DesiredProductLabel: "Complete Living Trust Package",
  FeeQuoted: 2495,
};

const JOINT = {
  ...SINGLE,
  JointClientFirstName: "John",
  JointClientLastName: "Doe",
  AlternateEmail: "john@example.com",
  FeeQuoted: 3795,
};

test("toCents reads numbers and currency strings and rejects non-positive values", () => {
  assert.equal(toCents(3795), 379500);
  assert.equal(toCents("$3,795.00"), 379500);
  assert.equal(toCents("0"), null);
  assert.equal(toCents(""), null);
  assert.equal(toCents("abc"), null);
  assert.equal(toCents(-5), null);
});

test("splitInstallments halves in whole dollars with the odd dollar last", () => {
  assert.deepEqual(splitInstallments(379500), {
    first: 189700,
    second: 189800,
  });
  assert.deepEqual(splitInstallments(249500), {
    first: 124700,
    second: 124800,
  });
  assert.deepEqual(splitInstallments(79500, 79500), {
    first: 79500,
    second: 0,
  });
});

test("a single client's data fills names, fee, installments and the trust default", () => {
  const res = buildFeeAgreementData(SINGLE, { now: NOW });
  assert.equal(res.ok, true);
  assert.equal(res.data.client1_name, "Jane Doe");
  assert.equal(res.data.client_names_upper, "JANE DOE");
  assert.equal(res.data.joint, false);
  assert.equal(res.data.single, true);
  assert.equal(res.data.flat_fee, "$2,495.00");
  assert.equal(res.data.installment_1, "$1,247.00");
  assert.equal(res.data.installment_2, "$1,248.00");
  assert.equal(res.data.trust_account, true);
  assert.equal(res.data.operating_account, false);
  assert.equal(res.data.agreement_date, "December 12, 2026");
  assert.deepEqual(res.warnings, []);
});

test("a joint matter names both clients and uses AlternateEmail for the second", () => {
  const res = buildFeeAgreementData(JOINT, { now: NOW });
  assert.equal(res.ok, true);
  assert.equal(res.data.joint, true);
  assert.equal(res.data.client_names, "Jane Doe and John Doe");
  assert.equal(res.data.client2_email, "john@example.com");
  assert.equal(res.data.installment_1, "$1,897.00");
  assert.equal(res.data.installment_2, "$1,898.00");
});

test("a joint matter without a second email warns instead of blocking", () => {
  const res = buildFeeAgreementData(
    { ...JOINT, AlternateEmail: "" },
    { now: NOW },
  );
  assert.equal(res.ok, true);
  assert.match(res.warnings.join(" "), /AlternateEmail/);
});

test("a first installment equal to the fee means one payment", () => {
  const res = buildFeeAgreementData(
    { ...SINGLE, FeeQuoted: 795, FeeFirstInstallment: 795 },
    { now: NOW },
  );
  assert.equal(res.data.one_payment, true);
  assert.equal(res.data.two_installments, false);
  assert.equal(res.data.installment_2, "$0.00");
});

test("missing fee, names or email block the draft and say which", () => {
  const res = buildFeeAgreementData(
    { FirstName: "Jane", FeeQuoted: "" },
    { now: NOW },
  );
  assert.equal(res.ok, false);
  const all = res.problems.join(" ");
  assert.match(all, /last name/);
  assert.match(all, /Email/);
  assert.match(all, /FeeQuoted/);
});

test("a first installment larger than the fee is a problem", () => {
  const res = buildFeeAgreementData(
    { ...SINGLE, FeeFirstInstallment: 3000 },
    { now: NOW },
  );
  assert.equal(res.ok, false);
  assert.match(res.problems.join(" "), /larger than FeeQuoted/);
});

test("half a joint client name is a problem", () => {
  const res = buildFeeAgreementData(
    { ...SINGLE, JointClientFirstName: "John" },
    { now: NOW },
  );
  assert.equal(res.ok, false);
  assert.match(res.problems.join(" "), /Joint client/);
});

test("the operating account over $1,000 adds the Rule 1.15(b)(2) warning", () => {
  const res = buildFeeAgreementData(
    { ...SINGLE, FeeOperatingAccount: true },
    { now: NOW },
  );
  assert.equal(res.data.operating_account, true);
  assert.match(res.warnings.join(" "), /1\.15\(b\)\(2\)/);
  const small = buildFeeAgreementData(
    { ...SINGLE, FeeQuoted: 395, FeeOperatingAccount: true },
    { now: NOW },
  );
  assert.equal(small.warnings.length, 0);
});

test("an unspecific product warns that scope needs checking", () => {
  const res = buildFeeAgreementData(
    { ...SINGLE, DesiredProductCode: "NOT_SURE_OTHER" },
    { now: NOW },
  );
  assert.match(res.warnings.join(" "), /scope/);
});

test("only the trust package ticks the scope boxes; other services warn", () => {
  const trust = buildFeeAgreementData(SINGLE, { now: NOW });
  assert.equal(trust.data.trust_package, true);
  assert.ok(!trust.warnings.some((w) => /checkboxes/.test(w)));

  const will = buildFeeAgreementData(
    {
      ...SINGLE,
      DesiredProductCode: "WILL_ONLY",
      DesiredProductLabel: "Will Only",
    },
    { now: NOW },
  );
  assert.equal(will.data.trust_package, false);
  assert.match(
    will.warnings.join(" "),
    /ticked only for the Complete Living Trust Package\. For Will Only/,
  );

  const unsure = buildFeeAgreementData(
    { ...SINGLE, DesiredProductCode: "NOT_SURE_OTHER" },
    { now: NOW },
  );
  assert.ok(!unsure.warnings.some((w) => /checkboxes/.test(w)));
});

test("renderFeeAgreement fills tags, including ones Word split across runs, and conditional sections", () => {
  const template = makeDocx([
    "Agreement between Michael Lehr and {client_names_upper}.",
    ["Client: {client1_", "name}"],
    "{#joint}Joint representation applies to {client2_name}.{/joint}",
    "{#single}Single client.{/single}",
    "Fee {flat_fee}: {installment_1} now and {installment_2} on delivery.",
    "{#trust_account}Held in trust until earned.{/trust_account}",
    "{#operating_account}Operating account.{/operating_account}",
  ]);
  const { data } = buildFeeAgreementData(JOINT, { now: NOW });

  const out = docxParagraphs(renderFeeAgreement(template, data));

  assert.equal(
    out[0],
    "Agreement between Michael Lehr and JANE DOE AND JOHN DOE.",
  );
  assert.equal(out[1], "Client: Jane Doe");
  assert.ok(out.includes("Joint representation applies to John Doe."));
  assert.ok(!out.some((p) => p.includes("Single client")));
  assert.ok(
    out.includes("Fee $3,795.00: $1,897.00 now and $1,898.00 on delivery."),
  );
  assert.ok(out.includes("Held in trust until earned."));
  assert.ok(!out.some((p) => p.includes("Operating account")));
});

test("a tag the service does not fill fails the draft instead of leaving a blank", () => {
  const template = makeDocx(["Hourly rate: {hourly_rate}"]);
  const { data } = buildFeeAgreementData(SINGLE, { now: NOW });
  assert.throws(
    () => renderFeeAgreement(template, data),
    (err) => err instanceof FeeTemplateError && /hourly_rate/.test(err.message),
  );
});

test("a broken tag fails with the template error's explanation", () => {
  const template = makeDocx(["{#joint}never closed"]);
  const { data } = buildFeeAgreementData(SINGLE, { now: NOW });
  assert.throws(
    () => renderFeeAgreement(template, data),
    (err) =>
      err instanceof FeeTemplateError &&
      /could not be filled/.test(err.message),
  );
});

test("draftBaseName is Last, First plus the date, without characters SharePoint refuses", () => {
  assert.equal(
    draftBaseName({ FirstName: "Ann", LastName: 'O"Neil/Smith' }, NOW),
    "ONeilSmith, Ann - Fee Agreement DRAFT 2026-12-12",
  );
  assert.equal(
    draftBaseName({}, NOW),
    "Client - Fee Agreement DRAFT 2026-12-12",
  );
});

test("the checklist covers 6148, 1.15(b), 1.4.2 and e-signature consent, plus joint consent for couples", () => {
  const single = reviewChecklist(
    buildFeeAgreementData(SINGLE, { now: NOW }).data,
  ).join("\n");
  assert.match(single, /6148\(a\)/);
  assert.match(single, /1\.15\(b\): trust account/);
  assert.match(single, /1\.4\.2/);
  assert.match(single, /1633\.5\(b\)/);
  assert.doesNotMatch(single, /Joint clients/);
  const joint = reviewChecklist(
    buildFeeAgreementData(JOINT, { now: NOW }).data,
  ).join("\n");
  assert.match(joint, /Joint clients/);
});

test("the draft-ready email links both files, escapes the name and says nothing was sent", () => {
  const { data } = buildFeeAgreementData(SINGLE, { now: NOW });
  const email = buildDraftReadyEmail({
    name: "Jane <b>Doe</b>",
    data,
    warnings: ["Check <this>"],
    docxUrl: "https://sp.example/draft.docx",
    pdfUrl: "https://sp.example/draft.pdf",
    pdfFailed: false,
    pipelineUrl: "javascript:alert(1)",
  });
  assert.match(email.subject, /ready to review: Jane <b>Doe<\/b>/);
  assert.match(email.text, /Nothing has been sent to the client/);
  assert.match(email.html, /href="https:\/\/sp\.example\/draft\.docx"/);
  assert.match(email.html, /Jane &lt;b&gt;Doe&lt;\/b&gt;/);
  assert.match(email.html, /Check &lt;this&gt;/);
  assert.doesNotMatch(email.html, /javascript:/);
});

test("the draft-ready email says when the PDF copy failed", () => {
  const { data } = buildFeeAgreementData(SINGLE, { now: NOW });
  const email = buildDraftReadyEmail({
    name: "Jane Doe",
    data,
    warnings: [],
    docxUrl: "https://sp.example/draft.docx",
    pdfFailed: true,
  });
  assert.match(email.text, /PDF copy: not created/);
  assert.match(email.text, /Save it as PDF from Word/);
});

test("the missing-fields and manual emails name the client and the next step", () => {
  const missing = buildMissingFieldsEmail({
    name: "Jane Doe",
    problems: ["Email is missing."],
  });
  assert.match(missing.subject, /not drafted yet: Jane Doe/);
  assert.match(missing.text, /Email is missing/);
  assert.match(missing.text, /do not need to change the Stage again/);
  const manual = buildManualDraftEmail({ name: "Jane Doe" });
  assert.match(manual.text, /not switched on/);
});
