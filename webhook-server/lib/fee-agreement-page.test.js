"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  parseBasicAuth,
  checkBasicAuth,
  isConfigured,
  formToFields,
  renderFeeAgreementForm,
  MIN_PASSWORD_LENGTH,
} = require("./fee-agreement-page");

const PRODUCTS = [
  { code: "WILL_ONLY", label: "Will Only" },
  { code: "TRUST_PACKAGE", label: "Complete Living Trust Package" },
];
const LOGIN = { user: "michael", password: "a-long-enough-password" };

function basic(user, pass) {
  return `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}`;
}

test("parseBasicAuth reads user and password, keeping colons in the password", () => {
  assert.deepEqual(parseBasicAuth(basic("m", "p:q")), {
    user: "m",
    pass: "p:q",
  });
  assert.equal(parseBasicAuth(""), null);
  assert.equal(parseBasicAuth("Bearer abc"), null);
  assert.equal(
    parseBasicAuth(`Basic ${Buffer.from("nocolon").toString("base64")}`),
    null,
  );
});

test("checkBasicAuth accepts only the exact user and password", () => {
  assert.equal(checkBasicAuth(basic(LOGIN.user, LOGIN.password), LOGIN), true);
  assert.equal(checkBasicAuth(basic(LOGIN.user, "wrong"), LOGIN), false);
  assert.equal(checkBasicAuth(basic("other", LOGIN.password), LOGIN), false);
  assert.equal(checkBasicAuth(undefined, LOGIN), false);
});

test("isConfigured needs a login, a long password and both templates", () => {
  const ok = {
    ...LOGIN,
    templateSingle: "Templates/Single.docx",
    templateJoint: "Templates/Joint.docx",
  };
  assert.equal(isConfigured(ok), true);
  assert.equal(isConfigured({ ...ok, user: "" }), false);
  assert.equal(isConfigured({ ...ok, templateJoint: "" }), false);
  assert.equal(
    isConfigured({ ...ok, password: "x".repeat(MIN_PASSWORD_LENGTH - 1) }),
    false,
  );
});

test("formToFields maps the form onto the pipeline field names", () => {
  const fields = formToFields(
    {
      firstName: " Ana ",
      lastName: "Diaz",
      email: "ana@example.com",
      jointFirstName: "",
      product: "TRUST_PACKAGE",
      fee: "2,495",
      operatingAccount: "on",
    },
    PRODUCTS,
  );
  assert.equal(fields.FirstName, "Ana");
  assert.equal(fields.DesiredProductCode, "TRUST_PACKAGE");
  assert.equal(fields.DesiredProductLabel, "Complete Living Trust Package");
  assert.equal(fields.FeeQuoted, "2,495");
  assert.equal(fields.FeeFirstInstallment, "");
  assert.equal(fields.FeeOperatingAccount, true);
  assert.equal(fields.JointClientFirstName, "");
});

test("formToFields ignores a product code that is not in the contract", () => {
  const fields = formToFields({ product: "MADE_UP" }, PRODUCTS);
  assert.equal(fields.DesiredProductCode, "");
  assert.equal(fields.DesiredProductLabel, "");
  assert.equal(formToFields({}, PRODUCTS).FeeOperatingAccount, false);
});

test("renderFeeAgreementForm escapes submitted values", () => {
  const html = renderFeeAgreementForm({
    products: PRODUCTS,
    values: { firstName: '"><script>x</script>' },
  });
  assert.ok(!html.includes("<script>x</script>"));
  assert.ok(html.includes("&quot;&gt;&lt;script&gt;"));
});

test("renderFeeAgreementForm asks to confirm warnings with a hidden field", () => {
  const withWarnings = renderFeeAgreementForm({
    products: PRODUCTS,
    values: { product: "WILL_ONLY" },
    warnings: ["Check the scope."],
  });
  assert.ok(withWarnings.includes('name="acknowledged" value="1"'));
  assert.ok(withWarnings.includes("Download the draft anyway"));
  assert.ok(withWarnings.includes('value="WILL_ONLY" selected'));

  const withProblems = renderFeeAgreementForm({
    products: PRODUCTS,
    problems: ["Email is missing."],
    warnings: ["Check the scope."],
  });
  assert.ok(!withProblems.includes('name="acknowledged"'));
  assert.ok(withProblems.includes('role="alert"'));
});
