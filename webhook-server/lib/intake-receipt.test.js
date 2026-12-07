"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createIntakeReceipt } = require("./intake-receipt");

const ITEM = { id: "42", fields: { Email: "jane@example.com" } };

function graphError(status) {
  const err = new Error(`graph ${status}`);
  err.status = status;
  return err;
}

function harness({
  getPipelineItem = async () => ITEM,
  findOpenItemByEmail = async () => ITEM,
  updatePipelineItem = async () => ({}),
  findSuccessByEventKey = async () => null,
} = {}) {
  const calls = { update: [], activity: [], mail: [], lock: [] };
  const receipt = createIntakeReceipt({
    sharepoint: {
      getPipelineItem,
      findOpenItemByEmail,
      updatePipelineItem: async (id, fields) => {
        calls.update.push({ id, fields });
        return updatePipelineItem(id, fields);
      },
    },
    activity: {
      findSuccessByEventKey,
      recordActivity: async (input) => {
        calls.activity.push(input);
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
    now: () => new Date("2026-12-07T18:00:00.000Z"),
  });
  return { receipt, calls };
}

test("a matched submission sets IntakeReceived and records the activity once", async () => {
  const { receipt, calls } = harness();

  const out = await receipt.recordIntakeReceived({
    leadId: 42,
    email: "",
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

test("a duplicate delivery writes nothing", async () => {
  const { receipt, calls } = harness({
    findSuccessByEventKey: async () => ({ id: "existing" }),
  });

  const out = await receipt.recordIntakeReceived({
    leadId: 42,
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
      findOpenItemByEmail: async () => null,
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
  });

  await receipt.recordIntakeReceived({ leadId: 42, submissionId: "sub-1" });

  assert.deepEqual(order, ["lock", "key-check", "unlock"]);
});

test("without a lead id it falls back to a lookup by email", async () => {
  let askedFor = null;
  const { receipt, calls } = harness({
    getPipelineItem: async () => {
      throw new Error("should not be called");
    },
    findOpenItemByEmail: async (email) => {
      askedFor = email;
      return ITEM;
    },
  });

  const out = await receipt.recordIntakeReceived({
    leadId: null,
    email: "jane@example.com",
    submissionId: "sub-2",
  });

  assert.equal(out.outcome, "recorded");
  assert.equal(askedFor, "jane@example.com");
  assert.equal(calls.lock[0], "42");
});

test("a submission with neither a lead id nor an email is reported, not dropped", async () => {
  const { receipt, calls } = harness();

  const out = await receipt.recordIntakeReceived({
    leadId: null,
    email: "",
    submissionId: "sub-3",
  });

  assert.equal(out.outcome, "unmatched");
  assert.equal(calls.update.length, 0);
  assert.equal(calls.mail.length, 1);
  assert.equal(calls.mail[0].to, "michael@example.com");
  assert.match(calls.mail[0].subject, /\[NEEDS MANUAL ENTRY\]/);
  assert.match(calls.mail[0].text, /sub-3/);
});

test("an unmatched notice carries no client contact detail", async () => {
  const { receipt, calls } = harness({ findOpenItemByEmail: async () => null });

  await receipt.recordIntakeReceived({
    leadId: null,
    email: "jane@example.com",
    submissionId: "sub-4",
  });

  const body = `${calls.mail[0].subject} ${calls.mail[0].text}`;
  assert.equal(body.includes("jane@example.com"), false);
});

test("a lead id for a deleted row is unmatched rather than an error", async () => {
  const { receipt, calls } = harness({
    getPipelineItem: async () => {
      throw graphError(404);
    },
  });

  const out = await receipt.recordIntakeReceived({
    leadId: 999,
    email: "",
    submissionId: "sub-5",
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
    leadId: 42,
    submissionId: "sub-6",
  });

  assert.equal(out.outcome, "failed");
  assert.equal(calls.activity.length, 0);
  assert.equal(calls.mail.length, 1);
  assert.match(calls.mail[0].subject, /\[ALERT\]/);
  assert.match(calls.mail[0].text, /sub-6/);
});
