"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createApprovalTokens, buildApprovalUrl } = require("./approval-token");

const T0 = 1_800_000_000_000;

function tokens(overrides = {}) {
  return createApprovalTokens({
    secret: "s3cret",
    now: () => T0,
    ...overrides,
  });
}

test("sign then verify returns ok", () => {
  const t = tokens();
  const { exp, sig } = t.sign("12");
  assert.equal(exp, T0 / 1000 + 30 * 24 * 3600);
  assert.equal(t.verify("12", exp, sig), "ok");
});

test("verify returns invalid for a different itemId", () => {
  const t = tokens();
  const { exp, sig } = t.sign("12");
  assert.equal(t.verify("13", exp, sig), "invalid");
});

test("verify returns invalid when exp is edited", () => {
  const t = tokens();
  const { exp, sig } = t.sign("12");
  assert.equal(t.verify("12", exp + 1, sig), "invalid");
  assert.equal(t.verify("12", String(exp + 1), sig), "invalid");
});

test("verify returns invalid for a wrong-length or non-hex sig", () => {
  const t = tokens();
  const { exp, sig } = t.sign("12");
  for (const bad of ["abc", "", `${sig}00`, sig.replace(/./, "z"), undefined]) {
    assert.equal(t.verify("12", exp, bad), "invalid");
  }
});

test("verify returns invalid for a non-numeric exp", () => {
  const t = tokens();
  const { sig } = t.sign("12");
  assert.equal(t.verify("12", "soon", sig), "invalid");
});

test("verify returns invalid for a token signed with another secret", () => {
  const { exp, sig } = tokens({ secret: "other" }).sign("12");
  assert.equal(tokens().verify("12", exp, sig), "invalid");
});

test("verify returns expired once now passes exp", () => {
  const { exp, sig } = tokens().sign("12");
  const later = tokens({ now: () => exp * 1000 + 1 });
  assert.equal(later.verify("12", exp, sig), "expired");
});

test("buildApprovalUrl strips a trailing slash and encodes the item id", () => {
  assert.equal(
    buildApprovalUrl("https://x.up.railway.app/", "12", { exp: 1, sig: "ab" }),
    "https://x.up.railway.app/approve/12?exp=1&sig=ab",
  );
  assert.equal(
    buildApprovalUrl("https://x.up.railway.app", "a/b", { exp: 1, sig: "ab" }),
    "https://x.up.railway.app/approve/a%2Fb?exp=1&sig=ab",
  );
});
