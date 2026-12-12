"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createIntakeTokens } = require("./intake-token");
const { createApprovalTokens } = require("./approval-token");

const SECRET = "test-intake-webhook-secret";

test("a formatted token round-trips to its item id", () => {
  const tokens = createIntakeTokens({ secret: SECRET });
  const value = tokens.format("42");
  assert.match(value, /^42\.\d+\.[0-9a-f]{64}$/);
  assert.deepEqual(tokens.parse(value), { itemId: "42", status: "ok" });
});

test("an edited item id is rejected", () => {
  const tokens = createIntakeTokens({ secret: SECRET });
  const value = tokens.format("42");
  const edited = value.replace(/^42\./, "41.");
  assert.deepEqual(tokens.parse(edited), { itemId: null, status: "invalid" });
});

test("a bare item id is rejected", () => {
  const tokens = createIntakeTokens({ secret: SECRET });
  assert.deepEqual(tokens.parse("42"), { itemId: null, status: "invalid" });
});

test("garbage and empty values are rejected without throwing", () => {
  const tokens = createIntakeTokens({ secret: SECRET });
  for (const value of ["", null, undefined, "../../etc", "42.1.zz", {}]) {
    assert.equal(tokens.parse(value).itemId, null);
  }
});

test("an expired token yields no item id", () => {
  let clock = 1_000_000_000_000;
  const tokens = createIntakeTokens({
    secret: SECRET,
    ttlSeconds: 60,
    now: () => clock,
  });
  const value = tokens.format("42");
  clock += 61_000;
  assert.deepEqual(tokens.parse(value), { itemId: null, status: "expired" });
});

test("a token signed with another secret is rejected", () => {
  const mine = createIntakeTokens({ secret: SECRET });
  const theirs = createIntakeTokens({ secret: "a-different-secret" });
  assert.equal(mine.parse(theirs.format("42")).itemId, null);
});

// Domain separation: approval-token.js signs the same `itemId.exp` message, and
// /approve emails the client a single-use booking link. An intake token must
// never be a valid approval signature even when both are configured from the
// same secret string.
test("an intake token is not a valid approval signature for the same secret", () => {
  const intake = createIntakeTokens({ secret: SECRET });
  const approvals = createApprovalTokens({ secret: SECRET });
  const [itemId, exp, sig] = intake.format("42").split(".");
  assert.equal(approvals.verify(itemId, exp, sig), "invalid");
});
