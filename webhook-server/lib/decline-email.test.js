"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  DECLINE_REASONS,
  SF_BAR_LRIS_URL,
  SF_BAR_LRIS_PHONE,
  buildDeclineEmail,
} = require("./decline-email");

test("general decline uses Template A with neutral wording and no referral when unchecked", () => {
  const msg = buildDeclineEmail({
    firstName: "Jane",
    reason: "at-capacity",
    includeReferral: false,
  });
  assert.equal(msg.subject, "Your inquiry to Michael Lehr");
  assert.ok(msg.text.startsWith("Hello Jane,"));
  assert.ok(
    msg.text.includes(
      "Michael reviewed your request and is not able to take on this matter.",
    ),
  );
  assert.ok(!msg.text.includes(SF_BAR_LRIS_URL));
  assert.ok(!msg.text.includes(SF_BAR_LRIS_PHONE));
  assert.ok(msg.text.includes("legal deadlines"));
  assert.ok(
    msg.text.includes("does not create an attorney-client relationship"),
  );
});

test("outside-practice-area uses Template B with practice-area focus wording", () => {
  const msg = buildDeclineEmail({
    firstName: "Jane",
    reason: "outside-practice-area",
    includeReferral: true,
  });
  assert.ok(
    msg.text.includes(
      "Michael's practice is focused on California estate planning, trust administration, and probate",
    ),
  );
  assert.ok(msg.text.includes(SF_BAR_LRIS_URL));
  assert.ok(msg.text.includes(SF_BAR_LRIS_PHONE));
  assert.ok(msg.html.includes(`href="${SF_BAR_LRIS_URL}"`));
  assert.ok(msg.html.includes(SF_BAR_LRIS_PHONE));
});

test("conflict reason uses general template and never mentions conflict", () => {
  const msg = buildDeclineEmail({
    firstName: "Jane",
    reason: "conflict",
    includeReferral: true,
  });
  assert.ok(!/conflict/i.test(msg.subject));
  assert.ok(!/conflict/i.test(msg.text));
  assert.ok(!/conflict/i.test(msg.html));
});

test("silent reason returns null", () => {
  assert.equal(
    buildDeclineEmail({ firstName: "Jane", reason: "silent" }),
    null,
  );
});

test("unknown reason throws", () => {
  assert.throws(
    () => buildDeclineEmail({ firstName: "Jane", reason: "made-up" }),
    /Unknown decline reason/,
  );
});

test("escapes firstName in HTML and falls back to Hello when blank", () => {
  const xss = buildDeclineEmail({
    firstName: "<script>alert(1)</script>",
    reason: "not-a-fit",
  });
  assert.ok(xss.html.includes("Hello &lt;script&gt;alert(1)&lt;/script&gt;,"));
  assert.ok(!xss.html.includes("<script>"));

  const empty = buildDeclineEmail({ firstName: "", reason: "not-a-fit" });
  assert.ok(empty.text.startsWith("Hello,"));
  assert.ok(empty.html.includes("<p>Hello,</p>"));
});

test("client-facing decline copy contains no em dashes", () => {
  for (const key of Object.keys(DECLINE_REASONS)) {
    const msg = buildDeclineEmail({
      firstName: "Jane",
      reason: key,
      includeReferral: true,
    });
    if (!msg) continue;
    assert.ok(!msg.subject.includes("—"), `${key} subject has em dash`);
    assert.ok(!msg.text.includes("—"), `${key} text has em dash`);
    assert.ok(!msg.html.includes("—"), `${key} html has em dash`);
  }
});
