"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createClioPaymentSync } = require("./clio-payment-sync");
const { createItemLock } = require("./pipeline-item-lock");

const NOW = Date.parse("2026-12-12T12:00:00Z");

function fakeApi(records) {
  const calls = [];
  return {
    calls,
    request: async (method, path, opts) => {
      calls.push({ method, path, opts });
      if (!(path in records)) throw new Error(`unexpected ${path}`);
      const record = records[path];
      if (record instanceof Error) throw record;
      return { data: record };
    },
  };
}

function apiError(status) {
  const err = new Error(`Clio API GET failed (${status})`);
  err.status = status;
  return err;
}

function fakeSharepoint({
  byEmail = [],
  byMatter = [],
  byConfirmedBy = [],
  items = {},
} = {}) {
  const updates = [];
  return {
    updates,
    findOpenItemByEmail: async () => byEmail,
    findItemsByClioMatterId: async () => byMatter,
    findItemsWithPaymentConfirmedBy: async () => byConfirmedBy,
    getPipelineItem: async (id) => ({ id, fields: items[id] || {} }),
    updatePipelineItem: async (id, fields) => {
      updates.push({ id, fields });
      items[id] = { ...(items[id] || {}), ...fields };
    },
  };
}

function fakeMailer() {
  const sent = [];
  return { sent, sendEmail: async (msg) => sent.push(msg) };
}

function sync({ api, sp, mailer = fakeMailer() }) {
  return {
    mailer,
    s: createClioPaymentSync({
      api,
      sharepointClient: sp,
      mailer,
      michaelEmail: "michael@example.com",
      itemLock: createItemLock(),
      now: () => NOW,
    }),
  };
}

const MATTER = {
  id: 55,
  display_number: "00055-Doe",
  client: {
    id: 9,
    name: "Jane Doe",
    primary_email_address: " jane@example.com ",
  },
};

function paidBill(overrides = {}) {
  return {
    id: 700,
    number: "17",
    state: "paid",
    total: 1250,
    paid_at: "2026-12-11",
    matters: [{ id: 55, display_number: "00055-Doe" }],
    ...overrides,
  };
}

// --- matters ---------------------------------------------------------------

test("links a new matter to the one open item with the client's email", async () => {
  const api = fakeApi({ "/matters/55.json": MATTER });
  const sp = fakeSharepoint({
    byEmail: [{ id: "3" }],
    items: { 3: { Title: "Doe, Jane" } },
  });
  const { s, mailer } = sync({ api, sp });

  const result = await s.handleEvent({ model: "matter", id: 55 });

  assert.equal(result.action, "linked");
  assert.deepEqual(sp.updates, [
    { id: "3", fields: { ClioMatterID: "55", MatterID: "00055-Doe" } },
  ]);
  assert.equal(mailer.sent.length, 0);
  assert.match(
    api.calls[0].opts.query.fields,
    /client\{id,name,primary_email_address\}/,
  );
});

test("emails Michael instead of guessing when no item matches", async () => {
  const api = fakeApi({ "/matters/55.json": MATTER });
  const sp = fakeSharepoint({ byEmail: [] });
  const { s, mailer } = sync({ api, sp });

  const result = await s.linkMatter(55);

  assert.equal(result.action, "no-match");
  assert.equal(sp.updates.length, 0);
  assert.equal(mailer.sent.length, 1);
  assert.match(
    mailer.sent[0].subject,
    /^\[Clio\] Matter 00055-Doe needs linking by hand$/,
  );
  assert.match(mailer.sent[0].text, /Set ClioMatterID to 55/);
});

test("emails Michael when several open items share the email", async () => {
  const api = fakeApi({ "/matters/55.json": MATTER });
  const sp = fakeSharepoint({ byEmail: [{ id: "1" }, { id: "2" }] });
  const { s, mailer } = sync({ api, sp });

  assert.equal((await s.linkMatter(55)).action, "multiple-matches");
  assert.equal(sp.updates.length, 0);
  assert.match(mailer.sent[0].text, /2 open pipeline items/);
});

test("emails Michael when the matter's client has no email", async () => {
  const api = fakeApi({
    "/matters/55.json": { ...MATTER, client: { id: 9, name: "Jane Doe" } },
  });
  const sp = fakeSharepoint();
  const { s, mailer } = sync({ api, sp });

  assert.equal((await s.linkMatter(55)).action, "no-email");
  assert.match(mailer.sent[0].subject, /has no client email/);
});

test("never overwrites an existing different ClioMatterID", async () => {
  const api = fakeApi({ "/matters/55.json": MATTER });
  const sp = fakeSharepoint({
    byEmail: [{ id: "3" }],
    items: { 3: { Title: "Doe, Jane", ClioMatterID: "44" } },
  });
  const { s, mailer } = sync({ api, sp });

  assert.equal((await s.linkMatter(55)).action, "conflict");
  assert.equal(sp.updates.length, 0);
  assert.match(mailer.sent[0].text, /already linked to Clio matter 44/);
});

test("linking keeps a MatterID Michael already set", async () => {
  const api = fakeApi({ "/matters/55.json": MATTER });
  const sp = fakeSharepoint({
    byEmail: [{ id: "3" }],
    items: { 3: { MatterID: "2026-004" } },
  });
  const { s } = sync({ api, sp });

  assert.equal((await s.linkMatter(55)).action, "linked");
  assert.deepEqual(sp.updates, [{ id: "3", fields: { ClioMatterID: "55" } }]);
});

test("an already-linked item with no MatterID gets Clio's matter number", async () => {
  const api = fakeApi({ "/matters/55.json": MATTER });
  const sp = fakeSharepoint({
    byEmail: [{ id: "3" }],
    items: { 3: { ClioMatterID: "55" } },
  });
  const { s, mailer } = sync({ api, sp });

  assert.equal((await s.linkMatter(55)).action, "already-linked");
  assert.deepEqual(sp.updates, [
    { id: "3", fields: { MatterID: "00055-Doe" } },
  ]);
  assert.equal(mailer.sent.length, 0);
});

test("a repeated matter event is a no-op", async () => {
  const api = fakeApi({ "/matters/55.json": MATTER });
  const sp = fakeSharepoint({
    byEmail: [{ id: "3" }],
    items: { 3: { ClioMatterID: "55", MatterID: "00055-Doe" } },
  });
  const { s, mailer } = sync({ api, sp });

  assert.equal((await s.linkMatter(55)).action, "already-linked");
  assert.equal(sp.updates.length, 0);
  assert.equal(mailer.sent.length, 0);
});

// --- bills -----------------------------------------------------------------

test("a draft bill is ignored", async () => {
  const api = fakeApi({ "/bills/700.json": paidBill({ state: "draft" }) });
  const sp = fakeSharepoint({ byMatter: [{ id: "3" }] });
  const { s, mailer } = sync({ api, sp });

  assert.equal(
    (await s.handleEvent({ model: "bill", id: 700 })).action,
    "skip-not-paid",
  );
  assert.equal(sp.updates.length, 0);
  assert.equal(mailer.sent.length, 0);
});

test("an issued bill on an unlinked matter is skipped quietly", async () => {
  const api = fakeApi({
    "/bills/700.json": paidBill({ state: "awaiting_payment" }),
  });
  const sp = fakeSharepoint();
  const { s, mailer } = sync({ api, sp });

  assert.equal(
    (await s.handleEvent({ model: "bill", id: 700 })).action,
    "skip-request",
  );
  assert.equal(sp.updates.length, 0);
  assert.equal(mailer.sent.length, 0);
});

test("an issued bill marks the deposit Requested, without an email", async () => {
  const api = fakeApi({
    "/bills/700.json": paidBill({ state: "awaiting_payment" }),
  });
  const sp = fakeSharepoint({
    byMatter: [{ id: "3" }],
    items: { 3: { DepositStatus: "Not requested" } },
  });
  const { s, mailer } = sync({ api, sp });

  assert.equal((await s.recordBill(700)).action, "requested-deposit");
  assert.deepEqual(sp.updates, [
    {
      id: "3",
      fields: {
        DepositStatus: "Requested",
        PaymentStatusConfirmedBy: "Clio (automatic)",
        PaymentStatusConfirmedAt: new Date(NOW).toISOString(),
      },
    },
  ]);
  assert.equal(mailer.sent.length, 0);
});

test("an issued bill after a paid deposit marks the final payment Requested", async () => {
  const api = fakeApi({
    "/bills/701.json": paidBill({ id: 701, state: "awaiting_payment" }),
  });
  const sp = fakeSharepoint({
    byMatter: [{ id: "3" }],
    items: { 3: { DepositStatus: "Paid", DepositClioBillID: "700" } },
  });
  const { s } = sync({ api, sp });

  assert.equal((await s.recordBill(701)).action, "requested-final");
  assert.equal(sp.updates[0].fields.FinalPaymentStatus, "Requested");
  assert.equal(sp.updates[0].fields.DepositStatus, undefined);
});

test("an issued bill never touches a slot already Requested or Paid", async () => {
  const api = fakeApi({
    "/bills/701.json": paidBill({ id: 701, state: "awaiting_payment" }),
  });
  const sp = fakeSharepoint({
    byMatter: [{ id: "3" }],
    items: { 3: { DepositStatus: "Requested" } },
  });
  const { s } = sync({ api, sp });
  assert.equal((await s.recordBill(701)).action, "already-requested");

  const sp2 = fakeSharepoint({
    byMatter: [{ id: "3" }],
    items: { 3: { DepositStatus: "Paid", FinalPaymentStatus: "Paid" } },
  });
  const { s: s2 } = sync({ api, sp: sp2 });
  assert.equal((await s2.recordBill(701)).action, "already-requested");
  assert.equal(sp.updates.length + sp2.updates.length, 0);
});

test("the first paid bill on a linked matter is recorded as the deposit", async () => {
  const api = fakeApi({ "/bills/700.json": paidBill() });
  const sp = fakeSharepoint({
    byMatter: [{ id: "3" }],
    items: { 3: { Title: "Doe, Jane" } },
  });
  const { s, mailer } = sync({ api, sp });

  const result = await s.recordBill(700);

  assert.equal(result.action, "recorded-deposit");
  assert.deepEqual(sp.updates[0].fields, {
    DepositStatus: "Paid",
    DepositPaidAt: "2026-12-11T00:00:00.000Z",
    DepositClioBillID: "700",
    PaymentStatusConfirmedBy: "Clio (automatic)",
    PaymentStatusConfirmedAt: "2026-12-12T12:00:00.000Z",
  });
  assert.equal(mailer.sent.length, 1);
  assert.match(mailer.sent[0].subject, /deposit recorded for Doe, Jane/);
  assert.match(mailer.sent[0].text, /\$1250\.00/);
  assert.match(mailer.sent[0].text, /stage has not changed/);
  assert.doesNotMatch(JSON.stringify(sp.updates), /Stage/);
});

test("the next paid bill is recorded as the final payment", async () => {
  const api = fakeApi({
    "/bills/701.json": paidBill({ id: 701, number: "18" }),
  });
  const sp = fakeSharepoint({
    byMatter: [{ id: "3" }],
    items: { 3: { DepositStatus: "Paid", DepositClioBillID: "700" } },
  });
  const { s } = sync({ api, sp });

  assert.equal((await s.recordBill(701)).action, "recorded-final");
  assert.equal(sp.updates[0].fields.FinalPaymentStatus, "Paid");
  assert.equal(sp.updates[0].fields.FinalPaymentClioBillID, "701");
});

test("a bill already recorded is not counted twice", async () => {
  const api = fakeApi({ "/bills/700.json": paidBill() });
  const sp = fakeSharepoint({
    byMatter: [{ id: "3" }],
    items: { 3: { DepositStatus: "Paid", DepositClioBillID: "700" } },
  });
  const { s, mailer } = sync({ api, sp });

  assert.equal((await s.recordBill(700)).action, "already-recorded");
  assert.equal(sp.updates.length, 0);
  assert.equal(mailer.sent.length, 0);
});

test("a third paid bill changes nothing and tells Michael", async () => {
  const api = fakeApi({ "/bills/702.json": paidBill({ id: 702 }) });
  const sp = fakeSharepoint({
    byMatter: [{ id: "3" }],
    items: { 3: { DepositStatus: "Paid", FinalPaymentStatus: "Paid" } },
  });
  const { s, mailer } = sync({ api, sp });

  assert.equal((await s.recordBill(702)).action, "extra-payment");
  assert.equal(sp.updates.length, 0);
  assert.match(mailer.sent[0].text, /Nothing was changed/);
});

test("a paid bill on an unlinked matter tells Michael", async () => {
  const api = fakeApi({ "/bills/700.json": paidBill() });
  const sp = fakeSharepoint({ byMatter: [] });
  const { s, mailer } = sync({ api, sp });

  assert.equal((await s.recordBill(700)).action, "no-item");
  assert.match(mailer.sent[0].text, /Set ClioMatterID to 55/);
});

test("a paid bill covering several matters is left for Michael", async () => {
  const api = fakeApi({
    "/bills/700.json": paidBill({ matters: [{ id: 1 }, { id: 2 }] }),
  });
  const sp = fakeSharepoint();
  const { s, mailer } = sync({ api, sp });

  assert.equal((await s.recordBill(700)).action, "not-one-matter");
  assert.equal(sp.updates.length, 0);
  assert.equal(mailer.sent.length, 1);
});

test("a failed notice email does not undo the update", async () => {
  const api = fakeApi({ "/bills/700.json": paidBill() });
  const sp = fakeSharepoint({ byMatter: [{ id: "3" }] });
  const mailer = {
    sendEmail: async () => {
      throw new Error("mail down");
    },
  };
  const { s } = sync({ api, sp, mailer });

  assert.equal((await s.recordBill(700)).action, "recorded-deposit");
  assert.equal(sp.updates.length, 1);
});

// --- reversals ---------------------------------------------------------------

test("a recorded deposit whose bill is voided goes back to Not requested", async () => {
  const api = fakeApi({ "/bills/700.json": paidBill({ state: "void" }) });
  const recorded = {
    Title: "Doe, Jane",
    DepositStatus: "Paid",
    DepositPaidAt: "2026-12-11T00:00:00Z",
    DepositClioBillID: "700",
  };
  const sp = fakeSharepoint({
    byMatter: [{ id: "3", fields: { ...recorded } }],
    items: { 3: { ...recorded } },
  });
  const { s, mailer } = sync({ api, sp });

  const result = await s.handleEvent({ model: "bill", id: 700 });

  assert.equal(result.action, "unrecorded-deposit");
  assert.deepEqual(sp.updates[0].fields, {
    DepositStatus: "Not requested",
    DepositPaidAt: null,
    DepositClioBillID: null,
    PaymentStatusConfirmedBy: "Clio (automatic)",
    PaymentStatusConfirmedAt: "2026-12-12T12:00:00.000Z",
  });
  assert.equal(mailer.sent.length, 1);
  assert.match(mailer.sent[0].subject, /deposit no longer paid for Doe, Jane/);
  assert.match(mailer.sent[0].text, /\(void\)/);
  assert.doesNotMatch(JSON.stringify(sp.updates), /Stage/);
});

test("a recorded final payment whose bill is unpaid again goes back to Requested", async () => {
  const api = fakeApi({
    "/bills/701.json": paidBill({ id: 701, state: "awaiting_payment" }),
  });
  const recorded = {
    DepositStatus: "Paid",
    DepositClioBillID: "700",
    FinalPaymentStatus: "Paid",
    FinalPaymentClioBillID: "701",
  };
  const sp = fakeSharepoint({
    byMatter: [{ id: "3", fields: { ...recorded } }],
    items: { 3: { ...recorded } },
  });
  const { s } = sync({ api, sp });

  assert.equal((await s.recordBill(701)).action, "unrecorded-final");
  assert.equal(sp.updates[0].fields.FinalPaymentStatus, "Requested");
  assert.equal(sp.updates[0].fields.FinalPaymentClioBillID, null);
  assert.equal(sp.updates[0].fields.DepositStatus, undefined);
});

test("an unpaid bill the sync never recorded changes nothing", async () => {
  const api = fakeApi({
    "/bills/702.json": paidBill({ id: 702, state: "void" }),
  });
  const sp = fakeSharepoint({
    byMatter: [{ id: "3", fields: { DepositClioBillID: "700" } }],
  });
  const { s, mailer } = sync({ api, sp });

  assert.equal((await s.recordBill(702)).action, "skip-not-paid");
  assert.equal(sp.updates.length, 0);
  assert.equal(mailer.sent.length, 0);
});

test("a bill paid again after a reversal is recorded again", async () => {
  const recorded = { DepositStatus: "Paid", DepositClioBillID: "700" };
  const items = { 3: { ...recorded } };
  const sp = fakeSharepoint({
    byMatter: [{ id: "3", fields: { ...recorded } }],
    items,
  });
  const voided = sync({
    api: fakeApi({
      "/bills/700.json": paidBill({ state: "awaiting_payment" }),
    }),
    sp,
  });
  await voided.s.recordBill(700);
  const repaid = sync({ api: fakeApi({ "/bills/700.json": paidBill() }), sp });

  assert.equal((await repaid.s.recordBill(700)).action, "recorded-deposit");
  assert.equal(items[3].DepositStatus, "Paid");
  assert.equal(items[3].DepositClioBillID, "700");
});

// --- reconcile ---------------------------------------------------------------

test("reconcile takes back payments whose bills are unpaid or deleted, and keeps paid ones", async () => {
  const one = {
    DepositStatus: "Paid",
    DepositClioBillID: "700",
    FinalPaymentStatus: "Paid",
    FinalPaymentClioBillID: "701",
  };
  const two = { DepositStatus: "Paid", DepositClioBillID: "800" };
  const api = fakeApi({
    "/bills/700.json": { id: 700, state: "paid" },
    "/bills/701.json": { id: 701, state: "awaiting_payment" },
    "/bills/800.json": apiError(404),
  });
  const sp = fakeSharepoint({
    byConfirmedBy: [
      { id: "3", fields: { ...one } },
      { id: "4", fields: { ...two } },
      { id: "5", fields: { DepositStatus: "Not requested" } },
    ],
    items: { 3: { ...one }, 4: { ...two } },
  });
  const { s, mailer } = sync({ api, sp });

  const summary = await s.reconcile();

  assert.deepEqual(summary, { checked: 3, unrecorded: 2, failed: 0 });
  assert.deepEqual(
    sp.updates.map((u) => [
      u.id,
      Object.keys(u.fields)[0],
      u.fields[Object.keys(u.fields)[0]],
    ]),
    [
      ["3", "FinalPaymentStatus", "Requested"],
      ["4", "DepositStatus", "Not requested"],
    ],
  );
  assert.equal(mailer.sent.length, 2);
  assert.match(mailer.sent[1].text, /\(deleted\)/);
});

test("reconcile keeps going after a Clio error and counts it", async () => {
  const api = fakeApi({
    "/bills/700.json": apiError(500),
    "/bills/800.json": { id: 800, state: "void" },
  });
  const sp = fakeSharepoint({
    byConfirmedBy: [
      { id: "3", fields: { DepositClioBillID: "700" } },
      { id: "4", fields: { DepositClioBillID: "800" } },
    ],
    items: { 3: { DepositClioBillID: "700" }, 4: { DepositClioBillID: "800" } },
  });
  const { s } = sync({ api, sp });

  assert.deepEqual(await s.reconcile(), {
    checked: 2,
    unrecorded: 1,
    failed: 1,
  });
  assert.equal(sp.updates.length, 1);
  assert.equal(sp.updates[0].id, "4");
});

test("other models are ignored", async () => {
  const { s } = sync({ api: fakeApi({}), sp: fakeSharepoint() });
  assert.equal(
    (await s.handleEvent({ model: "task", id: 1 })).action,
    "ignored",
  );
});
