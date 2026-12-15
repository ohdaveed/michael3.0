"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createLeadDecline } = require("./lead-decline");
const { createItemLock } = require("./pipeline-item-lock");

const NOW = new Date("2026-12-07T18:00:00.000Z");

function setup({
  lead,
  emailEnabled = true,
  mailOk = true,
  recordThrows = false,
  activityThrows = false,
  withActivity = true,
  itemLock = createItemLock(),
} = {}) {
  const state = {
    lead:
      lead === undefined
        ? {
            itemId: "9",
            firstName: "Jane",
            lastName: "Doe",
            email: "jane@example.com",
            service: "Will Only",
            stage: "New Inquiry",
            bookingLinkSentAt: null,
            bookingLinkSentBy: null,
            closedReason: null,
            stageChangedAt: null,
          }
        : lead,
  };
  const calls = { mail: [], record: [], activity: [] };
  const pipelineSync = {
    getLeadForApproval: async () => (state.lead ? { ...state.lead } : null),
    recordLeadDeclined: async (itemId, info) => {
      calls.record.push({ itemId, ...info });
      if (recordThrows) throw new Error("graph down");
      state.lead.stage = info.stage;
      state.lead.closedReason = info.closedReason;
      state.lead.stageChangedAt = info.at;
    },
  };
  const mailer = {
    sendEmail: async (msg) => {
      calls.mail.push(msg);
      if (msg.to === "michael@example.com") return { ok: true };
      return { ok: mailOk };
    },
  };
  const activityClient = withActivity
    ? {
        recordActivity: async (entry) => {
          calls.activity.push(entry);
          if (activityThrows) throw new Error("activity down");
          return { id: "act-1" };
        },
      }
    : null;
  const service = createLeadDecline({
    pipelineSync,
    mailer,
    alertTo: "michael@example.com",
    activityClient,
    emailEnabled,
    itemLock,
    now: () => NOW,
  });
  return { service, calls, state, itemLock };
}

test("declines with email when emailEnabled=true and records SharePoint + activity", async () => {
  const { service, calls } = setup();
  const result = await service.declineLead("9", {
    reason: "outside-practice-area",
    includeReferral: true,
  });

  assert.equal(result.status, "declined");
  assert.equal(result.emailed, true);
  assert.equal(result.stage, "Not a Fit");
  assert.equal(result.closedReason, "Outside practice area");
  assert.equal(calls.mail.length, 1);
  assert.equal(calls.mail[0].to, "jane@example.com");
  assert.ok(calls.mail[0].text.includes("https://www.sfbar.org/lris/"));
  assert.deepEqual(calls.record, [
    {
      itemId: "9",
      stage: "Not a Fit",
      closedReason: "Outside practice area",
      at: NOW.toISOString(),
    },
  ]);
  assert.equal(calls.activity.length, 1);
  assert.equal(calls.activity[0].eventType, "lead:declined");
  assert.equal(calls.activity[0].eventKey, "9|decline");
  assert.equal(calls.activity[0].actorOrFlow, "lead-decline");
});

test("closes without emailing when emailEnabled=false or reason=silent", async () => {
  for (const opts of [
    { emailEnabled: false, reason: "not-a-fit" },
    { emailEnabled: true, reason: "silent" },
  ]) {
    const { service, calls } = setup({ emailEnabled: opts.emailEnabled });
    const result = await service.declineLead("9", { reason: opts.reason });
    assert.equal(result.status, "declined");
    assert.equal(result.emailed, false);
    assert.equal(calls.mail.length, 0);
    assert.equal(calls.record.length, 1);
  }
});

test("returns invalid-reason without touching SharePoint or mail", async () => {
  const { service, calls } = setup();
  const result = await service.declineLead("9", { reason: "unknown" });
  assert.deepEqual(result, { status: "invalid-reason" });
  assert.equal(calls.mail.length, 0);
  assert.equal(calls.record.length, 0);
});

test("returns already-closed when stage is in CLOSED_STAGES", async () => {
  const { service, calls, state } = setup();
  state.lead.stage = "Declined";
  state.lead.closedReason = "At capacity";
  state.lead.stageChangedAt = "2026-12-06T10:00:00.000Z";

  const result = await service.declineLead("9", { reason: "not-a-fit" });
  assert.equal(result.status, "already-closed");
  assert.equal(result.closedReason, "At capacity");
  assert.equal(calls.mail.length, 0);
  assert.equal(calls.record.length, 0);
});

test("declines an unused booking link and tells the client to disregard it", async () => {
  const { service, calls, state } = setup();
  state.lead.stage = "Booking Link Sent";
  state.lead.bookingLinkSentAt = "2026-12-06T10:00:00.000Z";
  state.lead.bookingLinkSentBy = "Auto";

  const result = await service.declineLead("9", { reason: "conflict" });
  assert.equal(result.status, "declined");
  assert.equal(result.linkSentAt, "2026-12-06T10:00:00.000Z");
  assert.equal(calls.record.length, 1);
  assert.equal(calls.mail.length, 1);
  assert.match(calls.mail[0].text, /disregard the scheduling link/);
  // A conflict decline still never mentions the conflict.
  assert.doesNotMatch(calls.mail[0].text, /conflict/i);
});

test("a decline with no link sent leaves the link note out", async () => {
  const { service, calls } = setup();
  const result = await service.declineLead("9", { reason: "not-a-fit" });
  assert.equal(result.status, "declined");
  assert.equal(result.linkSentAt, undefined);
  assert.doesNotMatch(calls.mail[0].text, /scheduling link/);
});

test("returns booking-link-sent once the consultation is booked", async () => {
  const { service, calls, state } = setup();
  state.lead.stage = "Consult Scheduled";
  state.lead.bookingLinkSentAt = "2026-12-06T10:00:00.000Z";
  state.lead.bookingLinkSentBy = "Michael";

  const result = await service.declineLead("9", { reason: "not-a-fit" });
  assert.equal(result.status, "booking-link-sent");
  assert.equal(result.sentBy, "Michael");
  assert.equal(calls.mail.length, 0);
});

test("returns wrong-stage when stage is not New Inquiry", async () => {
  const { service, calls, state } = setup();
  state.lead.stage = "Consult Scheduled";

  const result = await service.declineLead("9", { reason: "not-a-fit" });
  assert.equal(result.status, "wrong-stage");
  assert.equal(calls.mail.length, 0);
});

test("returns no-email when emailEnabled=true on a non-silent reason without address", async () => {
  const { service, calls, state } = setup();
  state.lead.email = "";

  const result = await service.declineLead("9", { reason: "not-a-fit" });
  assert.equal(result.status, "no-email");
  assert.equal(calls.record.length, 0);
});

test("returns failed/email and leaves SharePoint untouched when mailer fails", async () => {
  const { service, calls } = setup({ mailOk: false });
  const result = await service.declineLead("9", { reason: "not-a-fit" });
  assert.equal(result.status, "failed");
  assert.equal(result.stage, "email");
  assert.equal(calls.record.length, 0);
});

test("alerts Michael when SharePoint write fails after sending decline email", async () => {
  const { service, calls } = setup({ recordThrows: true });
  const result = await service.declineLead("9", { reason: "at-capacity" });

  assert.equal(result.status, "declined");
  assert.equal(result.emailed, true);
  assert.equal(result.unrecorded, true);
  const alert = calls.mail.find((m) => m.to === "michael@example.com");
  assert.ok(alert);
  assert.match(alert.subject, /^\[ALERT\] Decline email sent/);
  assert.ok(alert.text.includes("9"));
  assert.ok(!alert.text.includes("jane@example.com"));
});

test("returns failed/sharepoint when silent close SharePoint write fails", async () => {
  const { service, calls } = setup({ emailEnabled: false, recordThrows: true });
  const result = await service.declineLead("9", { reason: "not-a-fit" });

  assert.equal(result.status, "failed");
  assert.equal(result.stage, "sharepoint");
  assert.equal(calls.mail.length, 0);
});

test("activity failure does not fail the decline", async () => {
  const { service } = setup({ activityThrows: true });
  const result = await service.declineLead("9", { reason: "silent" });
  assert.equal(result.status, "declined");
});

test("concurrent decline calls serialize under the per-item lock", async () => {
  const { service, calls } = setup();
  const results = await Promise.all([
    service.declineLead("9", { reason: "not-a-fit" }),
    service.declineLead("9", { reason: "at-capacity" }),
  ]);

  assert.deepEqual(results.map((r) => r.status).sort(), [
    "already-closed",
    "declined",
  ]);
  assert.equal(calls.mail.length, 1);
  assert.equal(calls.record.length, 1);
});
