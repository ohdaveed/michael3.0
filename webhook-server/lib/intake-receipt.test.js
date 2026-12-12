"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createIntakeReceipt } = require("./intake-receipt");
const { createIntakeTokens } = require("./intake-token");

const ITEM = { id: "42", fields: { Email: "jane@example.com" } };
const tokens = createIntakeTokens({ secret: "test-intake-secret" });
const TOKEN_42 = tokens.format("42");

function graphError(status) {
  const err = new Error(`graph ${status}`);
  err.status = status;
  return err;
}

function harness({
  getPipelineItem = async () => ITEM,
  findOpenItemByEmail = async () => [ITEM],
  updatePipelineItem = async () => ({}),
  findSuccessByEventKey = async () => null,
  recordActivity = async () => {},
} = {}) {
  const calls = {
    lookup: [],
    byEmail: [],
    update: [],
    activity: [],
    mail: [],
    lock: [],
  };
  const receipt = createIntakeReceipt({
    sharepoint: {
      getPipelineItem: async (id) => {
        calls.lookup.push(id);
        return getPipelineItem(id);
      },
      findOpenItemByEmail: async (email) => {
        calls.byEmail.push(email);
        return findOpenItemByEmail(email);
      },
      updatePipelineItem: async (id, fields) => {
        calls.update.push({ id, fields });
        return updatePipelineItem(id, fields);
      },
    },
    activity: {
      findSuccessByEventKey,
      recordActivity: async (input) => {
        calls.activity.push(input);
        return recordActivity(input);
      },
    },
    itemLock: {
      withItemLock: (id, fn) => {
        calls.lock.push(id);
        return fn();
      },
    },
    mailer: {
      sendEmail: async (input) => {
        calls.mail.push(input);
        return { ok: true };
      },
    },
    michaelEmail: "michael@example.com",
    tokens,
    now: () => new Date("2026-12-07T18:00:00.000Z"),
  });
  return { receipt, calls };
}

test("a signed token marks its row received and records the activity once", async () => {
  const { receipt, calls } = harness();

  const out = await receipt.recordIntakeReceived({
    leadToken: TOKEN_42,
    email: "jane@example.com",
    submissionId: "sub-1",
  });

  assert.equal(out.outcome, "recorded");
  assert.deepEqual(calls.update, [
    {
      id: "42",
      fields: {
        IntakeReceived: true,
        IntakeReceivedAt: "2026-12-07T18:00:00.000Z",
      },
    },
  ]);
  assert.equal(calls.activity.length, 1);
  assert.equal(calls.activity[0].eventKey, "intake-received:sub-1");
  assert.equal(calls.activity[0].outcome, "Success");
});

test("a forged or edited token never reaches Graph by id", async () => {
  const { receipt, calls } = harness({ findOpenItemByEmail: async () => [] });

  const out = await receipt.recordIntakeReceived({
    leadToken: TOKEN_42.replace(/^42\./, "41."),
    email: "",
    submissionId: "sub-2",
  });

  assert.equal(out.outcome, "unmatched");
  assert.equal(out.reason, "invalid-token");
  assert.deepEqual(calls.lookup, []);
  assert.deepEqual(calls.byEmail, []);
  assert.equal(calls.update.length, 0);
  assert.equal(calls.mail.length, 1);
});

test("a token for one row submitted with another client's email is refused", async () => {
  const { receipt, calls } = harness();

  const out = await receipt.recordIntakeReceived({
    leadToken: TOKEN_42,
    email: "attacker@example.com",
    submissionId: "sub-3",
  });

  assert.equal(out.outcome, "unmatched");
  assert.equal(out.reason, "email-mismatch");
  assert.equal(calls.update.length, 0);
  assert.match(calls.mail[0].subject, /\[NEEDS MANUAL ENTRY\]/);
});

test("a duplicate delivery writes nothing", async () => {
  const { receipt, calls } = harness({
    findSuccessByEventKey: async () => ({ id: "existing" }),
  });

  const out = await receipt.recordIntakeReceived({
    leadToken: TOKEN_42,
    email: "jane@example.com",
    submissionId: "sub-1",
  });

  assert.equal(out.outcome, "duplicate");
  assert.equal(calls.update.length, 0);
  assert.equal(calls.activity.length, 0);
});

test("the duplicate check runs inside the item lock", async () => {
  const order = [];
  const receipt = createIntakeReceipt({
    sharepoint: {
      getPipelineItem: async () => ITEM,
      findOpenItemByEmail: async () => [],
      updatePipelineItem: async () => ({}),
    },
    activity: {
      findSuccessByEventKey: async () => {
        order.push("key-check");
        return null;
      },
      recordActivity: async () => {},
    },
    itemLock: {
      withItemLock: async (id, fn) => {
        order.push("lock");
        const out = await fn();
        order.push("unlock");
        return out;
      },
    },
    mailer: { sendEmail: async () => ({ ok: true }) },
    michaelEmail: "michael@example.com",
    tokens,
  });

  await receipt.recordIntakeReceived({
    leadToken: TOKEN_42,
    email: "jane@example.com",
    submissionId: "sub-1",
  });

  assert.deepEqual(order, ["lock", "key-check", "unlock"]);
});

// The questionnaire is a public form, so an address alone is not authority to
// write: anyone who knows a client's email could otherwise mark that client's
// intake received. These three pin that only a verified token can.
test("an email address alone never marks a row, however well it matches", async () => {
  const { receipt, calls } = harness();

  const out = await receipt.recordIntakeReceived({
    leadToken: "",
    email: "jane@example.com",
    submissionId: "sub-4",
  });

  assert.equal(out.outcome, "unmatched");
  assert.equal(out.reason, "no-token");
  assert.deepEqual(calls.byEmail, []);
  assert.equal(calls.update.length, 0);
  assert.equal(calls.mail.length, 1);
});

test("a valid token with no submitted email is refused", async () => {
  const { receipt, calls } = harness();

  const out = await receipt.recordIntakeReceived({
    leadToken: TOKEN_42,
    email: "",
    submissionId: "sub-14",
  });

  assert.equal(out.outcome, "unmatched");
  assert.equal(out.reason, "email-mismatch");
  assert.equal(calls.update.length, 0);
});

test("a valid token whose row holds no email is refused", async () => {
  const { receipt, calls } = harness({
    getPipelineItem: async () => ({ id: "42", fields: {} }),
  });

  const out = await receipt.recordIntakeReceived({
    leadToken: TOKEN_42,
    email: "jane@example.com",
    submissionId: "sub-15",
  });

  assert.equal(out.outcome, "unmatched");
  assert.equal(out.reason, "email-mismatch");
  assert.equal(calls.update.length, 0);
});

test("an expired token is refused rather than falling back to email", async () => {
  let clock = 1_000_000_000_000;
  const shortLived = createIntakeTokens({
    secret: "test-intake-secret",
    ttlSeconds: 60,
    now: () => clock,
  });
  const stale = shortLived.format("42");
  clock += 61_000;

  const calls = { byEmail: [], update: [] };
  const receipt = createIntakeReceipt({
    sharepoint: {
      getPipelineItem: async () => ITEM,
      findOpenItemByEmail: async (email) => {
        calls.byEmail.push(email);
        return [ITEM];
      },
      updatePipelineItem: async (id) => {
        calls.update.push(id);
        return {};
      },
    },
    activity: {
      findSuccessByEventKey: async () => null,
      recordActivity: async () => {},
    },
    itemLock: { withItemLock: (id, fn) => fn() },
    mailer: { sendEmail: async () => ({ ok: true }) },
    michaelEmail: "michael@example.com",
    tokens: shortLived,
  });

  const out = await receipt.recordIntakeReceived({
    leadToken: stale,
    email: "jane@example.com",
    submissionId: "sub-5",
  });

  assert.equal(out.outcome, "unmatched");
  assert.equal(out.reason, "invalid-token");
  assert.deepEqual(calls.byEmail, []);
});

test("a submission with neither a token nor an email is reported, not dropped", async () => {
  const { receipt, calls } = harness();

  const out = await receipt.recordIntakeReceived({
    leadToken: "",
    email: "",
    submissionId: "sub-6",
  });

  assert.equal(out.outcome, "unmatched");
  assert.equal(calls.update.length, 0);
  assert.equal(calls.mail.length, 1);
  assert.equal(calls.mail[0].to, "michael@example.com");
  assert.match(calls.mail[0].subject, /\[NEEDS MANUAL ENTRY\]/);
  assert.match(calls.mail[0].text, /sub-6/);
});

test("an unmatched notice carries no client contact detail", async () => {
  const { receipt, calls } = harness({ findOpenItemByEmail: async () => [] });

  await receipt.recordIntakeReceived({
    leadToken: "",
    email: "jane@example.com",
    submissionId: "sub-7",
  });

  const body = `${calls.mail[0].subject} ${calls.mail[0].text}`;
  assert.equal(body.includes("jane@example.com"), false);
});

test("a token for a deleted row is unmatched rather than an error", async () => {
  const { receipt, calls } = harness({
    getPipelineItem: async () => {
      throw graphError(404);
    },
    findOpenItemByEmail: async () => [],
  });

  const out = await receipt.recordIntakeReceived({
    leadToken: TOKEN_42,
    email: "",
    submissionId: "sub-8",
  });

  assert.equal(out.outcome, "unmatched");
  assert.equal(calls.mail.length, 1);
});

test("a 400 from the update (columns absent) is reported as failed", async () => {
  const { receipt, calls } = harness({
    updatePipelineItem: async () => {
      throw graphError(400);
    },
  });

  const out = await receipt.recordIntakeReceived({
    leadToken: TOKEN_42,
    email: "jane@example.com",
    submissionId: "sub-9",
  });

  assert.equal(out.outcome, "failed");
  assert.equal(calls.activity.length, 0);
  assert.equal(calls.mail.length, 1);
  assert.match(calls.mail[0].subject, /\[ALERT\]/);
  assert.match(calls.mail[0].text, /sub-9/);
});

// lib/logger.js redacts by key name: `message` is on the list, `err` is not.
// The Graph error text embeds the request path and the response body, so the
// raw text must never be logged under a key the redactor does not know.
test("a Graph failure logs the status and keeps the message on a redacted key", async () => {
  const logged = [];
  const receipt = createIntakeReceipt({
    sharepoint: {
      getPipelineItem: async () => ITEM,
      findOpenItemByEmail: async () => [],
      updatePipelineItem: async () => {
        throw graphError(500);
      },
    },
    activity: {
      findSuccessByEventKey: async () => null,
      recordActivity: async () => {},
    },
    itemLock: { withItemLock: (id, fn) => fn() },
    mailer: { sendEmail: async () => ({ ok: true }) },
    michaelEmail: "michael@example.com",
    tokens,
    logger: {
      info: () => {},
      warn: () => {},
      error: (payload, msg) => logged.push({ payload, msg }),
    },
  });

  await receipt.recordIntakeReceived({
    leadToken: TOKEN_42,
    email: "jane@example.com",
    submissionId: "sub-12",
  });

  const failure = logged.find((l) => l.msg === "intake receipt failed");
  assert.ok(failure, "the failure was logged");
  assert.equal(failure.payload.status, 500);
  assert.equal("err" in failure.payload, false);
  assert.ok("message" in failure.payload);
});

test("tokens are required, because without them nothing can match", () => {
  assert.throws(
    () =>
      createIntakeReceipt({
        sharepoint: {},
        activity: {},
        itemLock: { withItemLock: (id, fn) => fn() },
        mailer: {},
        michaelEmail: "michael@example.com",
      }),
    /intake tokens/,
  );
});

test("the failure alert carries the status rather than the raw Graph text", async () => {
  const { receipt, calls } = harness({
    updatePipelineItem: async () => {
      const err = new Error(
        "[graph] GET /sites/x/lists/y/items?$filter=fields%2FEmail%20eq%20%27jane%40example.com%27 failed: 400 bad",
      );
      err.status = 400;
      throw err;
    },
  });

  await receipt.recordIntakeReceived({
    leadToken: TOKEN_42,
    email: "jane@example.com",
    submissionId: "sub-13",
  });

  const body = calls.mail[0].text;
  assert.match(body, /400/);
  assert.equal(body.includes("jane%40example.com"), false);
  assert.equal(body.includes("$filter"), false);
});

test("activity write failure after IntakeReceived succeeds does not blame missing IntakeReceived columns", async () => {
  const { receipt, calls } = harness({
    recordActivity: async () => {
      const err = new Error("activity list unreachable");
      err.status = 403;
      throw err;
    },
  });

  const out = await receipt.recordIntakeReceived({
    leadToken: TOKEN_42,
    email: "jane@example.com",
    submissionId: "sub-14",
  });

  assert.deepEqual(out, { outcome: "recorded", itemId: "42" });
  assert.equal(calls.update.length, 1);
  assert.equal(calls.mail.length, 1);
  assert.ok(calls.mail[0].subject.includes("activity log failed"));
  assert.equal(calls.mail[0].text.includes("missing the"), false);
});
