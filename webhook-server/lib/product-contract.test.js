"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mapLabelToCode } = require("./product-contract");

test("maps a known label to its stable code", () => {
  assert.equal(mapLabelToCode("Will Only"), "WILL_ONLY");
});

test("maps the multi-word label correctly", () => {
  assert.equal(
    mapLabelToCode("Complete Living Trust Package"),
    "TRUST_PACKAGE",
  );
});

test("returns null for an unrecognized label", () => {
  assert.equal(mapLabelToCode("Not a real service"), null);
});

test("returns null for an empty label", () => {
  assert.equal(mapLabelToCode(""), null);
});

// Michael doesn't practise elder law (removed from the site 2026-12-04, from
// the contract in v3). A Jotform submission still carrying the old label
// falls back to NOT_SURE_OTHER in the pipeline schema.
test("Elder Law is no longer a product", () => {
  assert.equal(mapLabelToCode("Elder Law"), null);
});
