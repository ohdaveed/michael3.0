"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  createClientNudges,
  nudgeCandidate,
  isWithinNudgeWindow,
  buildBookingNudgeEmail,
  buildIntakeNudgeEmail,
} = require("./client-nudges");
const { createApprovalTokens } = require("./approval-token");

const TZ = "America/Los_Angeles";
// Wednesday Dec 16, 2026, 10:30 PST.
const NOW = new Date("2026-12-16T18:30:00Z");

function bookingItem(id, sentAt, extra = {}) {
  return {
    id,
    fields: {
      Stage: "Booking Link Sent",
      FirstName: "Ada",
      LastName: "Lovelace",
      Email: "ada@example.com",
      BookingLinkSentAt: sentAt,
      ...extra,
    },
  };
}

function intakeItem(id, sentAt, extra = {}) {
  return {
    id,
    fields: {
      Stage: "Engaged (Accepted)",
      FirstName: "Ada",
      LastName: "Lovelace",
      Email: "ada@example.com",
      Phone: "+14155550100",
      OnboardingSent: true,
      OnboardingSentAt: sentAt,
      ...extra,
    },
  };
}

// Business days back from Wed Dec 16: Fri Dec 11 is 3, Tue Dec 8 is 6,
// Wed Dec 9 is 5, Wed Dec 2 is 10.
const THREE_BD = "2026-12-11T18:00:00Z";
const FIVE_BD = "2026-12-09T18:00:00Z";
const SIX_BD = "2026-12-08T18:00:00Z";
const TEN_BD = "2026-12-02T18:00:00Z";
const TWO_BD = "2026-12-14T18:00:00Z";

test("nudgeCandidate: booking link due at 3 and 6 business days", () => {
  assert.equal(nudgeCandidate(bookingItem(1, TWO_BD), NOW, TZ), null);
  const c = nudgeCandidate(bookingItem(1, THREE_BD), NOW, TZ);
  assert.equal(c.kind, "booking");
  assert.equal(c.dueNumber, 1);
  assert.equal(nudgeCandidate(bookingItem(1, SIX_BD), NOW, TZ).dueNumber, 2);
  // Capped at 2 however old.
  assert.equal(
    nudgeCandidate(bookingItem(1, "2026-10-01T18:00:00Z"), NOW, TZ).dueNumber,
    2,
  );
});

test("nudgeCandidate: intake due at 5 and 10 business days", () => {
  assert.equal(nudgeCandidate(intakeItem(2, THREE_BD), NOW, TZ), null);
  const c = nudgeCandidate(intakeItem(2, FIVE_BD), NOW, TZ);
  assert.equal(c.kind, "intake");
  assert.equal(c.dueNumber, 1);
  assert.equal(nudgeCandidate(intakeItem(2, TEN_BD), NOW, TZ).dueNumber, 2);
});

test("nudgeCandidate: stop conditions", () => {
  // Booked, received, moved on, closed, suppressed, no email.
  assert.equal(
    nudgeCandidate(
      bookingItem(1, SIX_BD, { CalendlyEventURI: "https://x" }),
      NOW,
      TZ,
    ),
    null,
  );
  assert.equal(
    nudgeCandidate(intakeItem(2, TEN_BD, { IntakeReceived: true }), NOW, TZ),
    null,
  );
  assert.equal(
    nudgeCandidate(intakeItem(2, TEN_BD, { OnboardingSent: false }), NOW, TZ),
    null,
  );
  assert.equal(
    nudgeCandidate(
      bookingItem(1, SIX_BD, { Stage: "Consult Scheduled" }),
      NOW,
      TZ,
    ),
    null,
  );
  assert.equal(
    nudgeCandidate(bookingItem(1, SIX_BD, { Stage: "No Response" }), NOW, TZ),
    null,
  );
  assert.equal(
    nudgeCandidate(
      bookingItem(1, SIX_BD, { Notes: "Called 12/10. [no nudge]" }),
      NOW,
      TZ,
    ),
    null,
  );
  assert.equal(
    nudgeCandidate(bookingItem(1, SIX_BD, { Email: "" }), NOW, TZ),
    null,
  );
});

test("isWithinNudgeWindow: weekdays from the send time until 17:00", () => {
  const opts = { timeZone: TZ, sendTime: "10:00" };
  assert.equal(
    isWithinNudgeWindow(new Date("2026-12-16T17:59:00Z"), opts),
    false,
  );
  assert.equal(
    isWithinNudgeWindow(new Date("2026-12-16T18:00:00Z"), opts),
    true,
  );
  assert.equal(
    isWithinNudgeWindow(new Date("2026-12-17T01:00:00Z"), opts),
    false,
  );
  // Saturday Dec 19.
  assert.equal(
    isWithinNudgeWindow(new Date("2026-12-19T19:00:00Z"), opts),
    false,
  );
});

test("reminder emails escape names and mark the last one", () => {
  const first = buildBookingNudgeEmail({
    firstName: "<b>Ada</b>",
    bookingUrl: "https://calendly.com/d/abc?x=1&y=2",
    number: 1,
  });
  assert.match(first.subject, /^Reminder:/);
  assert.ok(first.html.includes("&lt;b&gt;Ada&lt;/b&gt;"));
  assert.ok(!first.html.includes("<b>Ada</b>"));
  assert.ok(first.html.includes("x=1&amp;y=2"));
  assert.ok(first.text.includes("https://calendly.com/d/abc?x=1&y=2"));

  const last = buildIntakeNudgeEmail({
    firstName: "",
    intakeUrl: "https://form.jotform.com/1",
    number: 2,
  });
  assert.match(last.subject, /^Last reminder:/);
  assert.ok(last.text.startsWith("Hello,"));
});

function fakeDeps({ items, ledger = {}, mailOk = true, recordFails = false }) {
  const sent = [];
  const recorded = [];
  const byId = new Map(items.map((i) => [String(i.id), i]));
  return {
    sent,
    recorded,
    sharepointClient: {
      listOpenPipelineItems: async () => items,
      getPipelineItem: async (id) => byId.get(String(id)) || null,
    },
    activityClient: {
      findSuccessByEventKey: async (key) =>
        ledger[key] ? { fields: { EventTimestamp: ledger[key] } } : null,
      recordActivity: async (row) => {
        if (recordFails) throw new Error("ledger down");
        recorded.push(row);
        ledger[row.eventKey] = NOW.toISOString();
      },
    },
    mailer: {
      sendEmail: async (msg) => {
        sent.push(msg);
        return { ok: mailOk };
      },
    },
    calendly: {
      createSingleUseLink: async () => "https://calendly.com/d/fresh-link",
    },
  };
}

function nudger(deps, extra = {}) {
  return createClientNudges({
    sharepointClient: deps.sharepointClient,
    activityClient: deps.activityClient,
    mailer: deps.mailer,
    alertTo: "michael@example.com",
    calendly: deps.calendly,
    bookingTokens: createApprovalTokens({
      secret: "s".repeat(32),
      action: "booking",
      ttlSeconds: 3600,
    }),
    intakeInvite: { formUrl: "https://form.jotform.com/263411472337050" },
    timeZone: TZ,
    now: () => NOW,
    ...extra,
  });
}

test("run sends one tagged booking reminder and records it", async () => {
  const deps = fakeDeps({ items: [bookingItem(7, THREE_BD)] });
  const run = await nudger(deps).runOnce();
  assert.equal(run.action, "ran");
  assert.equal(deps.sent.length, 1);
  assert.equal(deps.sent[0].to, "ada@example.com");
  const url = new URL(deps.sent[0].text.match(/https:\/\/calendly\S+/)[0]);
  assert.match(url.searchParams.get("utm_content"), /^7\.\d+\.[0-9a-f]+$/);
  assert.equal(url.searchParams.get("email"), "ada@example.com");
  assert.equal(deps.recorded.length, 1);
  assert.equal(deps.recorded[0].eventKey, "nudge:booking:7:1");
  assert.equal(deps.recorded[0].pipelineItemId, "7");
  // Summary carries no client details.
  assert.ok(!deps.recorded[0].summary.includes("Ada"));
  assert.ok(!deps.recorded[0].summary.includes("@"));
});

test("run skips a reminder already in the ledger and sends the next", async () => {
  const deps = fakeDeps({
    items: [intakeItem(8, TEN_BD)],
    ledger: { "nudge:intake:8:1": "2026-12-09T18:00:00Z" },
  });
  await nudger(deps).runOnce();
  assert.equal(deps.sent.length, 1);
  assert.match(deps.sent[0].subject, /^Last reminder/);
  assert.equal(deps.recorded[0].eventKey, "nudge:intake:8:2");
  assert.ok(deps.sent[0].text.includes("form.jotform.com/263411472337050"));
});

test("run holds the second reminder until the interval has passed", async () => {
  // Enabled late: the row is old enough for #2, but #1 went out yesterday.
  const deps = fakeDeps({
    items: [bookingItem(9, "2026-11-02T18:00:00Z")],
    ledger: { "nudge:booking:9:1": "2026-12-15T18:00:00Z" },
  });
  await nudger(deps).runOnce();
  assert.equal(deps.sent.length, 0);
});

test("run sends nothing once both reminders are recorded", async () => {
  const deps = fakeDeps({
    items: [bookingItem(10, SIX_BD)],
    ledger: {
      "nudge:booking:10:1": "2026-12-11T18:00:00Z",
      "nudge:booking:10:2": "2026-12-16T18:00:00Z",
    },
  });
  await nudger(deps).runOnce();
  assert.equal(deps.sent.length, 0);
});

test("run runs once a day and only inside the window", async () => {
  const deps = fakeDeps({ items: [] });
  const n = nudger(deps);
  assert.equal((await n.runOnce()).action, "ran");
  assert.equal((await n.runOnce()).action, "already-ran");
  const early = nudger(deps, { now: () => new Date("2026-12-16T15:00:00Z") });
  assert.equal((await early.runOnce()).action, "outside-window");
});

test("a failed email is not recorded and the day stays open", async () => {
  const deps = fakeDeps({ items: [bookingItem(11, THREE_BD)], mailOk: false });
  const n = nudger(deps);
  const run = await n.runOnce();
  assert.equal(run.results[0].action, "failed");
  assert.equal(deps.recorded.length, 0);
  assert.equal((await n.runOnce()).action, "ran");
});

test("a sent but unrecorded reminder alerts Michael and is not resent", async () => {
  const deps = fakeDeps({
    items: [bookingItem(12, THREE_BD)],
    recordFails: true,
  });
  const n = nudger(deps);
  await n.runOnce();
  assert.equal(deps.sent.length, 2);
  assert.equal(deps.sent[1].to, "michael@example.com");
  assert.match(deps.sent[1].subject, /not recorded/);
  assert.ok(deps.sent[1].text.includes("nudge:booking:12:1"));
  await n.runOnce({ force: true });
  assert.equal(deps.sent.length, 2);
});

test("a kind is skipped when its dependency is not configured", async () => {
  const deps = fakeDeps({
    items: [bookingItem(13, THREE_BD), intakeItem(14, FIVE_BD)],
  });
  const n = nudger(deps, { calendly: null, intakeInvite: {} });
  assert.deepEqual(n.kindsEnabled, { booking: false, intake: false });
  await n.runOnce();
  assert.equal(deps.sent.length, 0);
});

test("a row that changed since the list read is not nudged", async () => {
  const listed = bookingItem(15, THREE_BD);
  const deps = fakeDeps({ items: [listed] });
  deps.sharepointClient.getPipelineItem = async () =>
    bookingItem(15, THREE_BD, { Stage: "Consult Scheduled" });
  await nudger(deps).runOnce();
  assert.equal(deps.sent.length, 0);
});
