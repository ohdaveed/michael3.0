"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createBookingApproval } = require("./booking-approval");

const URL_OK = "https://calendly.com/d/abc-123";
const NOW = new Date("2026-12-07T18:00:00.000Z");

function setup({
  lead,
  calendlyThrows,
  mailOk = true,
  recordThrows,
  linkUrl = URL_OK,
  bookingTokens = null,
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
          }
        : lead,
  };
  const calls = { links: 0, mail: [], record: [] };
  const pipelineSync = {
    getLeadForApproval: async () => (state.lead ? { ...state.lead } : null),
    recordBookingLinkSent: async (itemId, info) => {
      calls.record.push({ itemId, ...info });
      if (recordThrows) throw new Error("graph down");
      state.lead.bookingLinkSentAt = info.at;
      state.lead.bookingLinkSentBy = info.by;
    },
  };
  const calendly = {
    createSingleUseLink: async () => {
      calls.links++;
      if (calendlyThrows) throw new Error("calendly down");
      return linkUrl;
    },
  };
  const mailer = {
    sendEmail: async (msg) => {
      calls.mail.push(msg);
      if (msg.to === "michael@example.com") return { ok: true };
      return { ok: mailOk };
    },
  };
  const approval = createBookingApproval({
    pipelineSync,
    calendly,
    mailer,
    alertTo: "michael@example.com",
    now: () => NOW,
    bookingTokens,
  });
  const buildEmail = (l, url) => ({
    to: l.email,
    subject: "s",
    text: url,
    html: url,
  });
  return { approval, calls, state, buildEmail };
}

test("sends once and records by + sentAt", async () => {
  const { approval, calls, buildEmail } = setup();
  const result = await approval.sendBookingLink("9", {
    by: "Michael",
    buildEmail,
  });

  assert.equal(result.status, "sent");
  assert.equal(result.sentAt, NOW.toISOString());
  assert.equal(calls.links, 1);
  assert.equal(calls.mail.length, 1);
  assert.equal(calls.mail[0].to, "jane@example.com");
  assert.equal(
    calls.mail[0].text,
    `${URL_OK}?name=Jane+Doe&email=jane%40example.com`,
  );
  assert.deepEqual(calls.record, [
    { itemId: "9", by: "Michael", at: NOW.toISOString() },
  ]);
});

test("already-sent when bookingLinkSentAt is set", async () => {
  const { approval, calls, state, buildEmail } = setup();
  state.lead.bookingLinkSentAt = "2026-12-06T10:00:00.000Z";
  state.lead.bookingLinkSentBy = "Auto";

  const result = await approval.sendBookingLink("9", {
    by: "Michael",
    buildEmail,
  });

  assert.equal(result.status, "already-sent");
  assert.equal(result.sentAt, "2026-12-06T10:00:00.000Z");
  assert.equal(result.sentBy, "Auto");
  assert.equal(calls.links, 0);
  assert.equal(calls.mail.length, 0);
});

test("concurrent sends for one item send one email", async () => {
  const { approval, calls, buildEmail } = setup();
  const results = await Promise.all([
    approval.sendBookingLink("9", { by: "Michael", buildEmail }),
    approval.sendBookingLink("9", { by: "Michael", buildEmail }),
  ]);

  assert.deepEqual(results.map((r) => r.status).sort(), [
    "already-sent",
    "sent",
  ]);
  assert.equal(calls.mail.length, 1);
  assert.equal(calls.links, 1);
});

test("not-found for a missing item", async () => {
  const { approval, calls, buildEmail } = setup({ lead: null });
  const result = await approval.sendBookingLink("9", {
    by: "Michael",
    buildEmail,
  });
  assert.deepEqual(result, { status: "not-found" });
  assert.equal(calls.links, 0);
});

test("no-email for an item without an address", async () => {
  const { approval, calls, state, buildEmail } = setup();
  state.lead.email = "";
  const result = await approval.sendBookingLink("9", {
    by: "Michael",
    buildEmail,
  });
  assert.equal(result.status, "no-email");
  assert.equal(calls.links, 0);
  assert.equal(calls.mail.length, 0);
});

test("calendly failure returns failed/calendly and records nothing", async () => {
  const { approval, calls, buildEmail } = setup({ calendlyThrows: true });
  const result = await approval.sendBookingLink("9", {
    by: "Michael",
    buildEmail,
  });
  assert.equal(result.status, "failed");
  assert.equal(result.stage, "calendly");
  assert.equal(calls.mail.length, 0);
  assert.equal(calls.record.length, 0);
});

test("email failure returns failed/email and records nothing", async () => {
  const { approval, calls, buildEmail } = setup({ mailOk: false });
  const result = await approval.sendBookingLink("9", {
    by: "Michael",
    buildEmail,
  });
  assert.equal(result.status, "failed");
  assert.equal(result.stage, "email");
  assert.equal(calls.record.length, 0);
});

test("record failure after a sent email still returns sent and alerts Michael with the item ID", async () => {
  const { approval, calls, buildEmail } = setup({ recordThrows: true });
  const result = await approval.sendBookingLink("9", {
    by: "Auto",
    buildEmail,
  });

  assert.equal(result.status, "sent");
  const alert = calls.mail.find((m) => m.to === "michael@example.com");
  assert.ok(alert, "an alert was sent");
  assert.match(alert.subject, /^\[ALERT\]/);
  assert.ok(alert.text.includes("9"));
  assert.ok(!alert.text.includes("jane@example.com"));
  assert.ok(!alert.subject.includes("jane@example.com"));
});

test("wrong-stage when the item has moved past New Inquiry", async () => {
  const { approval, calls, state, buildEmail } = setup();
  state.lead.stage = "Engaged (Accepted)";
  const result = await approval.sendBookingLink("9", {
    by: "Auto",
    buildEmail,
  });
  assert.equal(result.status, "wrong-stage");
  assert.equal(result.lead.stage, "Engaged (Accepted)");
  assert.equal(calls.links, 0);
  assert.equal(calls.mail.length, 0);
  assert.equal(calls.record.length, 0);
});

test("prefill leaves out a missing name and keeps existing query params", async () => {
  const { approval, calls, buildEmail } = setup({
    lead: {
      itemId: "9",
      firstName: "",
      lastName: "",
      email: "jane@example.com",
      stage: "New Inquiry",
      bookingLinkSentAt: null,
    },
  });
  await approval.sendBookingLink("9", { by: "Michael", buildEmail });
  assert.equal(calls.mail[0].text, `${URL_OK}?email=jane%40example.com`);
});

test("prefillBookingUrl appends to a URL that already has a query", () => {
  const { prefillBookingUrl } = require("./booking-approval");
  assert.equal(
    prefillBookingUrl("https://calendly.com/d/x?month=2026-12", {
      firstName: " Ana ",
      lastName: "O'Neil",
      email: "a@b.co",
    }),
    "https://calendly.com/d/x?month=2026-12&name=Ana+O%27Neil&email=a%40b.co",
  );
});

test("a malformed booking_url fails as stage prefill, not calendly", async () => {
  const { approval, calls, buildEmail } = setup({ linkUrl: "not a url" });
  const result = await approval.sendBookingLink("9", {
    by: "Michael",
    buildEmail,
  });
  assert.equal(result.status, "failed");
  assert.equal(result.stage, "prefill");
  assert.equal(calls.mail.length, 0);
  assert.equal(calls.record.length, 0);
});

// Audit #242: the single-use link carries a signed tag naming the pipeline
// row, so a booking under another email still finds it.
const { createApprovalTokens } = require("./approval-token");
const { bookingTagFor, itemIdFromBookingTag } = require("./booking-approval");

function bookingTokens(nowMs = NOW.getTime(), secret = "s3cret") {
  return createApprovalTokens({
    secret,
    action: "booking",
    ttlSeconds: 3600,
    now: () => nowMs,
  });
}

test("the sent link carries the signed row tag in utm_content", async () => {
  const tokens = bookingTokens();
  const { approval, calls, buildEmail } = setup({ bookingTokens: tokens });
  await approval.sendBookingLink("9", { by: "Michael", buildEmail });
  const url = new URL(calls.mail[0].text);
  const tag = url.searchParams.get("utm_content");
  assert.ok(tag && tag.length <= 255, tag);
  assert.ok(!tag.includes("jane"), "the tag holds no client details");
  assert.equal(itemIdFromBookingTag(tokens, tag), "9");
  assert.equal(url.searchParams.get("email"), "jane@example.com");
});

test("without booking tokens the link has no utm_content", async () => {
  const { approval, calls, buildEmail } = setup();
  await approval.sendBookingLink("9", { by: "Michael", buildEmail });
  assert.equal(
    new URL(calls.mail[0].text).searchParams.get("utm_content"),
    null,
  );
});

test("itemIdFromBookingTag rejects edited, foreign, expired and other-action tags", () => {
  const tokens = bookingTokens();
  const tag = bookingTagFor(tokens, "9");
  const [, exp, sig] = tag.split(".");
  assert.equal(itemIdFromBookingTag(tokens, tag), "9");
  // Another row's id with this row's signature.
  assert.equal(itemIdFromBookingTag(tokens, `10.${exp}.${sig}`), null);
  // Signed with another secret.
  assert.equal(
    itemIdFromBookingTag(
      tokens,
      bookingTagFor(bookingTokens(undefined, "other"), "9"),
    ),
    null,
  );
  // Expired.
  const later = bookingTokens(NOW.getTime() + 2 * 3600 * 1000);
  assert.equal(itemIdFromBookingTag(later, tag), null);
  // An approve token for the same row is not a booking tag.
  const approve = createApprovalTokens({
    secret: "s3cret",
    now: () => NOW.getTime(),
  });
  const a = approve.sign("9");
  assert.equal(itemIdFromBookingTag(tokens, `9.${a.exp}.${a.sig}`), null);
  // Junk and absent values.
  for (const junk of [undefined, null, "", "utm-campaign", "9..abc"]) {
    assert.equal(itemIdFromBookingTag(tokens, junk), null);
  }
  assert.equal(itemIdFromBookingTag(null, tag), null);
});
