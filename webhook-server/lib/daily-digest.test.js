"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  createDailyDigest,
  categorizeDigestItems,
  buildDigestEmail,
  isWithinSendWindow,
  businessDaysBetween,
  getTwoBusinessDayWindowEnd,
} = require("./daily-digest");

const TZ = "America/Los_Angeles";

test("isWithinSendWindow enforces weekdays, target time, noon cutoff, and DST", () => {
  // Monday Dec 7, 2026 at 07:29 PST (15:29 UTC) -> false
  assert.equal(
    isWithinSendWindow(new Date("2026-12-07T15:29:00Z"), {
      timeZone: TZ,
      sendTime: "07:30",
    }),
    false,
  );
  // Monday Dec 7, 2026 at 07:30 PST (15:30 UTC) -> true
  assert.equal(
    isWithinSendWindow(new Date("2026-12-07T15:30:00Z"), {
      timeZone: TZ,
      sendTime: "07:30",
    }),
    true,
  );
  // Monday Dec 7, 2026 at 12:00 PST (20:00 UTC) -> false (noon cutoff)
  assert.equal(
    isWithinSendWindow(new Date("2026-12-07T20:00:00Z"), {
      timeZone: TZ,
      sendTime: "07:30",
    }),
    false,
  );
  // Saturday Dec 5, 2026 at 08:00 PST -> false
  assert.equal(
    isWithinSendWindow(new Date("2026-12-05T16:00:00Z"), {
      timeZone: TZ,
      sendTime: "07:30",
    }),
    false,
  );
  // Daylight Saving Time: Monday Jul 13, 2026 at 07:30 PDT (14:30 UTC) -> true
  assert.equal(
    isWithinSendWindow(new Date("2026-07-13T14:30:00Z"), {
      timeZone: TZ,
      sendTime: "07:30",
    }),
    true,
  );
  // 07:29 PDT (14:29 UTC) -> false
  assert.equal(
    isWithinSendWindow(new Date("2026-07-13T14:29:00Z"), {
      timeZone: TZ,
      sendTime: "07:30",
    }),
    false,
  );
});

test("businessDaysBetween skips weekends accurately", () => {
  // Friday Dec 4 4:00 PM PST -> Monday Dec 7 8:00 AM PST = 1 business day
  assert.equal(
    businessDaysBetween(
      "2026-12-05T00:00:00.000Z", // Dec 4 16:00 PST
      new Date("2026-12-07T16:00:00.000Z"), // Dec 7 08:00 PST
      TZ,
    ),
    1,
  );
  // Friday Dec 4 -> Tuesday Dec 8 = 2 business days
  assert.equal(
    businessDaysBetween(
      "2026-12-05T00:00:00.000Z",
      new Date("2026-12-08T16:00:00.000Z"),
      TZ,
    ),
    2,
  );
  // Saturday Dec 5 -> Monday Dec 7 = 0 business days (first business day)
  assert.equal(
    businessDaysBetween(
      "2026-12-05T20:00:00.000Z",
      new Date("2026-12-07T16:00:00.000Z"),
      TZ,
    ),
    0,
  );
});

test("getTwoBusinessDayWindowEnd spans Friday through end of Monday", () => {
  // Friday Dec 4, 2026 07:30 PST -> Tuesday Dec 8 00:00 PST (08:00 UTC)
  const end = getTwoBusinessDayWindowEnd(
    new Date("2026-12-04T15:30:00.000Z"),
    TZ,
  );
  assert.equal(end.toISOString(), "2026-12-08T08:00:00.000Z");

  // Tuesday Dec 8, 2026 07:30 PST -> Thursday Dec 10 00:00 PST (08:00 UTC)
  const tueEnd = getTwoBusinessDayWindowEnd(
    new Date("2026-12-08T15:30:00.000Z"),
    TZ,
  );
  assert.equal(tueEnd.toISOString(), "2026-12-10T08:00:00.000Z");
});

test("categorizeDigestItems sorts sections, flags 2+ biz day SLA and NEEDS REVIEW, and spots stalled items", () => {
  const now = new Date("2026-12-08T15:30:00.000Z"); // Tue Dec 8, 07:30 PST
  const openItems = [
    {
      id: "1",
      webUrl: "https://sp.example/1",
      fields: {
        FirstName: "Fresh",
        LastName: "Lead",
        DesiredProductLabel: "Will Only",
        Stage: "New Inquiry",
        InquiryReceivedAt: "2026-12-07T18:00:00.000Z", // 1 biz day
      },
    },
    {
      id: "2",
      webUrl: "https://sp.example/2",
      fields: {
        FirstName: "Old",
        LastName: "Lead",
        DesiredProductLabel: "Probate Administration",
        Stage: "New Inquiry",
        InquiryReceivedAt: "2026-12-04T18:00:00.000Z", // 2 biz days
        Notes: "[NEEDS REVIEW: multiple open matters for this email]",
      },
    },
    {
      id: "3",
      fields: {
        FirstName: "Soon",
        LastName: "Consult",
        DesiredProductLabel: "Trust Amendment",
        Stage: "Consult Scheduled",
        ConsultStart: "2026-12-09T18:00:00.000Z", // Wed Dec 9 10:00 PST
        ConsultEnd: "2026-12-09T18:30:00.000Z",
      },
    },
    {
      id: "4",
      fields: {
        FirstName: "Far",
        LastName: "Consult",
        DesiredProductLabel: "Will Only",
        Stage: "Consult Scheduled",
        ConsultStart: "2026-12-11T18:00:00.000Z", // Fri Dec 11 (outside 2 biz days)
        ConsultEnd: "2026-12-11T18:30:00.000Z",
      },
    },
    {
      id: "5",
      fields: {
        FirstName: "Past",
        LastName: "Consult",
        DesiredProductLabel: "Will Only",
        Stage: "Consult Scheduled",
        ConsultStart: "2026-12-07T18:00:00.000Z",
        ConsultEnd: "2026-12-07T18:30:00.000Z",
      },
    },
    {
      id: "6",
      fields: {
        FirstName: "Cancel",
        LastName: "Person",
        DesiredProductLabel: "Elder Law",
        Stage: "Consult Cancelled",
      },
    },
    {
      id: "7",
      fields: {
        FirstName: "Unbooked",
        LastName: "Person",
        DesiredProductLabel: "Will Only",
        Stage: "Booking Link Sent",
        BookingLinkSentAt: "2026-11-25T18:00:00.000Z", // >5 biz days
      },
    },
    {
      id: "8",
      fields: {
        FirstName: "Stale",
        LastName: "Intake",
        DesiredProductLabel: "Trust Administration",
        Stage: "Consult Held",
        StageChangedAt: "2026-11-28T18:00:00.000Z", // >7 days
      },
    },
  ];
  const failedActivities = [
    {
      id: "a1",
      fields: {
        EventTimestamp: "2026-12-08T10:00:00.000Z",
        EventType: "stage:Consult Held",
        Summary: 'Stage "Consult Held" processing failed',
        ErrorDetails: "Graph 503",
      },
    },
  ];

  const summary = categorizeDigestItems({
    openItems,
    failedActivities,
    now,
    timeZone: TZ,
  });

  assert.deepEqual(
    summary.newInquiries.map((i) => i.itemId),
    ["2", "1"],
  );
  assert.equal(summary.newInquiries[0].slaBreached, true);
  assert.equal(summary.newInquiries[0].needsReview, true);
  assert.equal(summary.newInquiries[1].slaBreached, false);

  assert.deepEqual(
    summary.upcomingConsults.map((i) => i.itemId),
    ["3"],
  );
  assert.deepEqual(
    summary.stalled.pastConsults.map((i) => i.itemId),
    ["5"],
  );
  assert.deepEqual(
    summary.stalled.cancelledConsults.map((i) => i.itemId),
    ["6"],
  );
  assert.deepEqual(
    summary.stalled.unbookedApproved.map((i) => i.itemId),
    ["7"],
  );
  assert.deepEqual(
    summary.stalled.waitingOnIntake.map((i) => i.itemId),
    ["8"],
  );
  assert.equal(summary.errors.length, 1);
  assert.deepEqual(summary.counts, {
    newInquiries: 2,
    upcomingConsults: 1,
    stalled: 4,
    errors: 1,
  });
});

test("an engaged client who has not returned the questionnaire needs follow-up after 7 days", () => {
  const now = new Date("2026-12-08T15:30:00.000Z");
  const engaged = (id, extra) => ({
    id,
    fields: {
      FirstName: "Ada",
      LastName: id,
      Stage: "Engaged (Accepted)",
      OnboardingSent: true,
      OnboardingSentAt: "2026-11-28T18:00:00.000Z",
      ...extra,
    },
  });
  const summary = categorizeDigestItems({
    openItems: [
      engaged("late"),
      engaged("recent", { OnboardingSentAt: "2026-12-05T18:00:00.000Z" }),
      engaged("returned", { IntakeReceived: true }),
      engaged("by-hand", {
        OnboardingSentAt: null,
        StageChangedAt: "2026-11-29T18:00:00.000Z",
      }),
      engaged("unsent", { OnboardingSent: false, OnboardingSentAt: null }),
    ],
    now,
  });
  assert.deepEqual(
    summary.stalled.waitingOnIntake.map((i) => i.itemId),
    ["late", "by-hand"],
  );
  const { text } = buildDigestEmail({ summary, now });
  assert.match(text, /Questionnaire sent 9 days ago — not returned/);
});

test("buildDigestEmail escapes HTML, omits PII from subject, and omits buttons on NEEDS REVIEW items", () => {
  const now = new Date("2026-12-08T15:30:00.000Z");
  const summary = categorizeDigestItems({
    openItems: [
      {
        id: "1",
        webUrl: "https://sp.example/item?id=1&view=1",
        fields: {
          FirstName: "<Jane>",
          LastName: "Doe",
          DesiredProductLabel: "Will & Trust",
          Stage: "New Inquiry",
          InquiryReceivedAt: "2026-12-04T18:00:00.000Z",
          Notes: "Confidential asset note should never appear",
        },
      },
      {
        id: "2",
        fields: {
          FirstName: "Flagged",
          LastName: "Person",
          DesiredProductLabel: "Will Only",
          Stage: "New Inquiry",
          InquiryReceivedAt: "2026-12-07T18:00:00.000Z",
          Notes: "[NEEDS REVIEW: multiple open matters]",
        },
      },
    ],
    now,
    timeZone: TZ,
  });

  const email = buildDigestEmail({
    summary,
    dateLabel: "Tuesday, Dec 8",
    shortDateLabel: "Tue Dec 8",
    timeZone: TZ,
    buildApproveUrl: (id) => `https://x.test/approve/${id}?exp=1&sig=aa`,
    buildDeclineUrl: (id) => `https://x.test/decline/${id}?exp=1&sig=bb`,
  });

  assert.equal(email.subject, "Daily pipeline digest — Tue Dec 8 (2 new)");
  assert.ok(!email.subject.includes("Jane"));
  assert.ok(!email.text.includes("Confidential asset note"));
  assert.ok(!email.html.includes("Confidential asset note"));
  assert.ok(email.html.includes("&lt;Jane&gt; Doe"));
  assert.ok(email.html.includes("Will &amp; Trust"));
  assert.ok(email.html.includes("https://x.test/approve/1?exp=1&amp;sig=aa"));
  assert.ok(email.html.includes("https://x.test/decline/1?exp=1&amp;sig=bb"));
  assert.ok(!email.html.includes("/approve/2"));
  assert.ok(!email.html.includes("/decline/2"));
  assert.ok(email.html.includes("NEEDS REVIEW"));
});

test("createDailyDigest deduplicates across restarts and respects sendWhenEmpty", async () => {
  const now = new Date("2026-12-08T15:30:00.000Z"); // Tue Dec 8, 07:30 PST
  const recordedKeys = new Set();
  const calls = { mail: [], activity: [] };
  const activityClient = {
    findSuccessByEventKey: async (key) =>
      recordedKeys.has(key) ? { id: "row-1" } : null,
    listRecentFailedActivities: async () => [],
    recordActivity: async (entry) => {
      calls.activity.push(entry);
      recordedKeys.add(entry.eventKey);
      return { id: "row-1" };
    },
  };
  const sharepointClient = {
    listOpenPipelineItems: async () => [],
  };
  const mailer = {
    sendEmail: async (msg) => {
      calls.mail.push(msg);
      return { ok: true };
    },
  };

  // Quiet morning with sendWhenEmpty=true sends heartbeat and records eventKey
  const d1 = createDailyDigest({
    sharepointClient,
    activityClient,
    mailer,
    to: "michael@example.com",
    sendWhenEmpty: true,
    now: () => now,
  });
  const r1 = await d1.runOnce();
  assert.equal(r1.action, "sent");
  assert.equal(calls.mail.length, 1);
  assert.match(calls.mail[0].subject, /all clear/);
  assert.equal(calls.activity[0].pipelineItemId, null);
  assert.equal(calls.activity[0].eventKey, "digest:2026-12-08");

  // Simulated restart (fresh instance) sees the recorded eventKey and skips
  const d2 = createDailyDigest({
    sharepointClient,
    activityClient,
    mailer,
    to: "michael@example.com",
    sendWhenEmpty: true,
    now: () => now,
  });
  const r2 = await d2.runOnce();
  assert.equal(r2.action, "already-sent");
  assert.equal(calls.mail.length, 1);

  // New day with sendWhenEmpty=false skips sending
  const nextDay = new Date("2026-12-09T15:30:00.000Z");
  const d3 = createDailyDigest({
    sharepointClient,
    activityClient,
    mailer,
    to: "michael@example.com",
    sendWhenEmpty: false,
    now: () => nextDay,
  });
  const r3 = await d3.runOnce();
  assert.equal(r3.action, "skipped-empty");
  assert.equal(calls.mail.length, 1);
});
