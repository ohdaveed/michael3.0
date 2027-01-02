"use strict";

const crypto = require("crypto");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("./server");
const { createClioGrowClient } = require("./lib/clio-grow");

function fakePipelineSync(overrides = {}) {
  const calls = { tally: [], booking: [], cancellation: [], chat: [] };
  return {
    calls,
    syncTallyMessage: async (input) => {
      calls.tally.push(input);
      if (overrides.tallyThrows) throw new Error("sync failed");
      if (overrides.tallyDuplicate) {
        return { ok: true, action: "no-op-duplicate", itemId: "1" };
      }
      if (overrides.tallyUpdated) {
        return { ok: true, action: "updated", itemId: "1" };
      }
      if (overrides.tallyFlagsMultiple) {
        return { ok: true, action: "flagged-multiple", itemId: "x" };
      }
      return { ok: true, action: "created", itemId: "1" };
    },
    syncCalendlyBooking: async (input) => {
      calls.booking.push(input);
      return (
        overrides.bookingResult || { ok: true, action: "created", itemId: "1" }
      );
    },
    syncCalendlyCancellation: async (input) => {
      calls.cancellation.push(input);
      return { ok: true, action: "cancelled", itemId: "1" };
    },
    syncChatLead: async (input) => {
      calls.chat.push(input);
      if (overrides.chatThrows) throw new Error("chat sync failed");
      if (!input.email || !String(input.email).trim()) {
        return { ok: true, action: "skipped-no-email" };
      }
      return { ok: true, action: "created", itemId: "1" };
    },
  };
}

function fakeMailer(overrides = {}) {
  const calls = [];
  return {
    calls,
    sendEmail: async (input) => {
      calls.push(input);
      if (overrides.ok === false) {
        return { ok: false, error: overrides.error || "mail failed" };
      }
      return { ok: true };
    },
  };
}

function fakeClioGrowClient(overrides = {}) {
  const calls = [];
  return {
    calls,
    submitLead: async (input) => {
      calls.push(input);
      if (overrides.throws) {
        const err = new Error(
          overrides.errorMessage || "Clio Grow request failed (503)",
        );
        err.status = overrides.status || 503;
        throw err;
      }
      if (overrides.skipped) {
        return { ok: true, skipped: true };
      }
      return { ok: true, status: 201 };
    },
  };
}

async function withServer(pipelineSync, fn, appOptions = {}) {
  const app = createApp({
    pipelineSync,
    mailer: fakeMailer(),
    clioGrowClient: fakeClioGrowClient(),
    calendlySigningKey: "test-calendly-signing-key",
    ...appOptions,
  });
  // Not every address: macOS would then hand out a port another app already
  // holds on 127.0.0.1, and that app would answer the test's requests.
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const TALLY_BODY = {
  data: {
    submissionId: "test-001",
    formId: "4ax92A",
    fields: [
      { label: "First name", value: "Jane" },
      { label: "Last name", value: "Doe" },
      { label: "Email", value: "jane@example.com" },
      { label: "Phone", value: "415-555-0100" },
      { label: "Service needed", value: "Will Only" },
      { label: "Message", value: "Test message." },
      { label: "form_source", value: "lehr-law-contact" },
      { label: "contract_version", value: "2" },
      { label: "page", value: "contact" },
    ],
  },
};

test("POST /webhooks/tally is retired and returns 410 without calling sync, mailer, or Clio Grow", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer();
  const clioGrowClient = fakeClioGrowClient();
  await withServer(
    sync,
    async (base) => {
      const res = await fetch(`${base}/webhooks/tally`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(TALLY_BODY),
      });
      assert.equal(res.status, 410);
      assert.deepEqual(await res.json(), { error: "Tally webhook retired" });
      assert.equal(sync.calls.tally.length, 0);
      assert.equal(mailer.calls.length, 0);
      assert.equal(clioGrowClient.calls.length, 0);
    },
    { mailer, clioGrowClient, leadAckEnabled: true },
  );
});

// The Jotform handler responds before its email sends finish — poll until the
// background block has produced the expected number of mailer calls.
async function until(cond, timeoutMs = 2000) {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error("Timed out waiting for background processing");
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

test("POST /webhooks/jotform sends the lead an acknowledgment when leadAckEnabled is true", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer();
  await withServer(
    sync,
    async (base) => {
      const res = await postJotform(base, jotformForm());
      assert.equal(res.status, 200);
      await until(() => mailer.calls.length >= 2);
      const ack = mailer.calls.find(
        (c) => c.to === "test.person@example.invalid",
      );
      assert.ok(ack, "expected an email to the lead");
      assert.ok(ack.text.includes("what-to-expect.html"));
      assert.ok(!/calendly|book a free consultation/i.test(ack.text));
      assert.ok(!/calendly|book a free consultation/i.test(ack.html));
      const michael = mailer.calls.find(
        (c) => c.to !== "test.person@example.invalid",
      );
      assert.ok(michael, "Michael's notification must still send");
    },
    { mailer, leadAckEnabled: true, jotformWebhookSecret: JOTFORM_SECRET },
  );
});

test("POST /webhooks/jotform sends no lead acknowledgment when leadAckEnabled is false (default)", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer();
  await withServer(
    sync,
    async (base) => {
      const res = await postJotform(base, jotformForm());
      assert.equal(res.status, 200);
      await until(() => mailer.calls.length >= 1);
      // Give any stray second send a moment to appear before asserting.
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.equal(mailer.calls.length, 1);
      assert.notEqual(mailer.calls[0].to, "test.person@example.invalid");
    },
    { mailer, leadAckEnabled: false, jotformWebhookSecret: JOTFORM_SECRET },
  );
});

test("POST /webhooks/jotform skips the lead acknowledgment when the submission has no usable email", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer();
  await withServer(
    sync,
    async (base) => {
      const res = await postJotform(
        base,
        jotformForm({ raw: { q4_email: "" } }),
      );
      assert.equal(res.status, 200);
      await until(() => mailer.calls.length >= 1);
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.equal(mailer.calls.length, 1);
    },
    { mailer, leadAckEnabled: true, jotformWebhookSecret: JOTFORM_SECRET },
  );
});

test("POST /webhooks/jotform submits lead to Clio Grow with blank phone when omitted and submits even when SharePoint throws", async () => {
  const sync = fakePipelineSync({ tallyThrows: true });
  const mailer = fakeMailer();
  const clioRequests = [];
  const clioGrowClient = createClioGrowClient({
    inboxToken: "jotform-clio-secret",
    retryDelayMs: 0,
    fetchImpl: async (url, init) => {
      clioRequests.push({ url, body: JSON.parse(init.body) });
      return { ok: true, status: 201, text: async () => "" };
    },
  });

  await withServer(
    sync,
    async (base) => {
      const res = await postJotform(
        base,
        jotformForm({ raw: { q5_phoneNumber: {} } }),
      );
      assert.equal(res.status, 200);
      await until(() => clioRequests.length === 1);
      assert.equal(clioRequests[0].url, "https://grow.clio.com/inbox_leads");
      assert.equal(
        clioRequests[0].body.inbox_lead_token,
        "jotform-clio-secret",
      );
      assert.equal(
        clioRequests[0].body.inbox_lead.from_source,
        "Website Consultation Request",
      );
      assert.equal(clioRequests[0].body.inbox_lead.from_phone, "");
    },
    { mailer, clioGrowClient, jotformWebhookSecret: JOTFORM_SECRET },
  );
});

const CALENDLY_CREATED_BODY = {
  event: "invitee.created",
  payload: {
    uri: "https://api.calendly.com/scheduled_events/abc/invitees/def",
    invitee: { name: "Jane Doe", email: "jane@example.com" },
    event: {
      name: "Estate Planning Consultation",
      start_time: "2026-08-01T18:00:00.000Z",
      end_time: "2026-08-01T18:30:00.000Z",
    },
    cancel_url: "https://calendly.com/cancellations/def",
    reschedule_url: "https://calendly.com/reschedulings/def",
    questions_and_answers: [],
  },
};

function calendlyHeaders(body, timestamp = Math.floor(Date.now() / 1000)) {
  const rawBody = JSON.stringify(body);
  const signature = crypto
    .createHmac("sha256", "test-calendly-signing-key")
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");
  return {
    "Content-Type": "application/json",
    "calendly-webhook-signature": `t=${timestamp},v1=${signature}`,
  };
}

test("POST /webhooks/calendly (invitee.created) calls syncCalendlyBooking and returns 200", async () => {
  const sync = fakePipelineSync();
  await withServer(sync, async (base) => {
    const res = await fetch(`${base}/webhooks/calendly`, {
      method: "POST",
      headers: calendlyHeaders(CALENDLY_CREATED_BODY),
      body: JSON.stringify(CALENDLY_CREATED_BODY),
    });
    assert.equal(res.status, 200);
    assert.equal(sync.calls.booking.length, 1);
    assert.equal(
      sync.calls.booking[0].eventUri,
      "https://api.calendly.com/scheduled_events/abc/invitees/def",
    );
  });
});

const CALENDLY_CANCELED_BODY = {
  event: "invitee.canceled",
  payload: {
    uri: "https://api.calendly.com/scheduled_events/abc/invitees/def",
    invitee: {
      name: "Jane Doe",
      email: "jane@example.com",
      cancellation: { reason: "scheduling conflict" },
    },
    event: {
      name: "Estate Planning Consultation",
      start_time: "2026-08-01T18:00:00.000Z",
    },
  },
};

test("POST /webhooks/calendly (invitee.canceled) calls syncCalendlyCancellation and returns 200", async () => {
  const sync = fakePipelineSync();
  await withServer(sync, async (base) => {
    const res = await fetch(`${base}/webhooks/calendly`, {
      method: "POST",
      headers: calendlyHeaders(CALENDLY_CANCELED_BODY),
      body: JSON.stringify(CALENDLY_CANCELED_BODY),
    });
    assert.equal(res.status, 200);
    assert.equal(sync.calls.cancellation.length, 1);
    assert.equal(
      sync.calls.cancellation[0].eventUri,
      "https://api.calendly.com/scheduled_events/abc/invitees/def",
    );
  });
});

// Calendly's current (v2) webhook shape, per developer.calendly.com: for
// invitee.* events `payload` is the Invitee itself (name/email at the top
// level), `payload.event` is the scheduled-event URI string, and the event
// details live in `payload.scheduled_event`. The fixtures above model an
// older, enriched shape; a live booking on 2026-12-03 arrived in this one
// and logged startTime "(unknown)".
const CALENDLY_V2_CREATED_BODY = {
  event: "invitee.created",
  payload: {
    uri: "https://api.calendly.com/scheduled_events/v2evt/invitees/v2inv",
    name: "Pat Example",
    first_name: null,
    last_name: null,
    email: "pat@example.com",
    event: "https://api.calendly.com/scheduled_events/v2evt",
    scheduled_event: {
      uri: "https://api.calendly.com/scheduled_events/v2evt",
      name: "Estate Planning Consultation",
      start_time: "2026-08-01T18:00:00.000000Z",
      end_time: "2026-08-01T18:30:00.000000Z",
    },
    cancel_url: "https://calendly.com/cancellations/v2inv",
    reschedule_url: "https://calendly.com/reschedulings/v2inv",
    questions_and_answers: [],
  },
};

test("POST /webhooks/calendly reads name, email and start time from a v2 invitee.created payload", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer();
  await withServer(
    sync,
    async (base) => {
      const res = await fetch(`${base}/webhooks/calendly`, {
        method: "POST",
        headers: calendlyHeaders(CALENDLY_V2_CREATED_BODY),
        body: JSON.stringify(CALENDLY_V2_CREATED_BODY),
      });
      assert.equal(res.status, 200);
      await until(() => mailer.calls.length >= 1);

      const booking = sync.calls.booking[0];
      assert.equal(booking.name, "Pat Example");
      assert.equal(booking.email, "pat@example.com");
      assert.equal(booking.startTime, "2026-08-01T18:00:00.000000Z");
      assert.equal(booking.endTime, "2026-08-01T18:30:00.000000Z");

      const mail = mailer.calls[0];
      assert.ok(mail.subject.includes("Pat Example"), mail.subject);
      assert.ok(!mail.subject.includes("(unknown)"), mail.subject);
      assert.ok(mail.subject.includes("August 1, 2026"), mail.subject);
      assert.ok(mail.text.includes("pat@example.com"));
    },
    { mailer },
  );
});

// Audit #242: a reschedule is one change of time (docs/client-pipeline.md
// Flow B), not a cancellation plus a fresh booking. Calendly sends both
// halves, in no guaranteed order.
const OLD_INVITEE =
  "https://api.calendly.com/scheduled_events/oldevt/invitees/oldinv";

test("POST /webhooks/calendly: the canceled half of a reschedule sends no alert and leaves the pipeline row alone", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer();
  const body = {
    event: "invitee.canceled",
    payload: {
      ...CALENDLY_V2_CREATED_BODY.payload,
      uri: OLD_INVITEE,
      status: "canceled",
      rescheduled: true,
      new_invitee: CALENDLY_V2_CREATED_BODY.payload.uri,
      cancellation: { canceled_by: "Pat Example", canceler_type: "invitee" },
    },
  };
  await withServer(
    sync,
    async (base) => {
      const res = await fetch(`${base}/webhooks/calendly`, {
        method: "POST",
        headers: calendlyHeaders(body),
        body: JSON.stringify(body),
      });
      assert.equal(res.status, 200);
      // Let the background task run to completion before asserting nothing.
      await new Promise((r) => setTimeout(r, 50));
      assert.equal(mailer.calls.length, 0);
      assert.equal(sync.calls.cancellation.length, 0);
    },
    { mailer },
  );
});

test("POST /webhooks/calendly: the created half of a reschedule says rescheduled and names the old time", async () => {
  const sync = fakePipelineSync({
    bookingResult: {
      ok: true,
      action: "updated",
      itemId: "7",
      previousStart: "2026-07-30T17:00:00.000Z",
    },
  });
  const mailer = fakeMailer();
  const body = {
    event: "invitee.created",
    payload: {
      ...CALENDLY_V2_CREATED_BODY.payload,
      old_invitee: OLD_INVITEE,
    },
  };
  await withServer(
    sync,
    async (base) => {
      const res = await fetch(`${base}/webhooks/calendly`, {
        method: "POST",
        headers: calendlyHeaders(body),
        body: JSON.stringify(body),
      });
      assert.equal(res.status, 200);
      await until(() => mailer.calls.length >= 1);
      assert.equal(sync.calls.booking.length, 1);
      const mail = mailer.calls[0];
      assert.ok(
        mail.subject.startsWith("Rescheduled: Pat Example"),
        mail.subject,
      );
      assert.ok(!mail.subject.includes("New booking"), mail.subject);
      assert.ok(mail.text.includes("Consultation rescheduled"));
      assert.ok(mail.text.includes("July 30, 2026"), mail.text);
      assert.ok(mail.html.includes("Consultation rescheduled"));
      assert.ok(mail.html.includes("July 30, 2026"));
    },
    { mailer },
  );
});

test("POST /webhooks/calendly: a plain booking still reads as new, with no Was line", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer();
  await withServer(
    sync,
    async (base) => {
      await fetch(`${base}/webhooks/calendly`, {
        method: "POST",
        headers: calendlyHeaders(CALENDLY_V2_CREATED_BODY),
        body: JSON.stringify(CALENDLY_V2_CREATED_BODY),
      });
      await until(() => mailer.calls.length >= 1);
      const mail = mailer.calls[0];
      assert.ok(mail.subject.startsWith("New booking:"), mail.subject);
      assert.ok(!mail.text.includes("Was:"));
    },
    { mailer },
  );
});

test("POST /webhooks/calendly: a real cancellation tells Michael the single-use link is spent", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer();
  const body = {
    event: "invitee.canceled",
    payload: {
      ...CALENDLY_V2_CREATED_BODY.payload,
      status: "canceled",
      rescheduled: false,
      new_invitee: null,
      cancellation: { reason: "changed my mind", canceler_type: "invitee" },
    },
  };
  await withServer(
    sync,
    async (base) => {
      await fetch(`${base}/webhooks/calendly`, {
        method: "POST",
        headers: calendlyHeaders(body),
        body: JSON.stringify(body),
      });
      await until(() => sync.calls.cancellation.length >= 1);
      const mail = mailer.calls[0];
      assert.ok(mail.subject.startsWith("Booking canceled"), mail.subject);
      for (const part of [mail.text, mail.html]) {
        assert.ok(part.includes("single-use booking link is used up"), part);
      }
    },
    { mailer },
  );
});

test("POST /webhooks/calendly passes a verified booking-link tag to the sync, and drops a forged one", async () => {
  const { createApprovalTokens } = require("./lib/approval-token");
  const { bookingTagFor } = require("./lib/booking-approval");
  const bookingTokens = createApprovalTokens({
    secret: "test-booking-secret",
    action: "booking",
  });
  const good = bookingTagFor(bookingTokens, "12");
  const forged = good.replace(/^12\./, "13.");
  for (const [utm, expected] of [
    [good, "12"],
    [forged, null],
    [null, null],
  ]) {
    const sync = fakePipelineSync();
    const body = {
      event: "invitee.created",
      payload: {
        ...CALENDLY_V2_CREATED_BODY.payload,
        email: "pat.other@example.com",
        tracking: { utm_content: utm, utm_source: null },
      },
    };
    await withServer(
      sync,
      async (base) => {
        const res = await fetch(`${base}/webhooks/calendly`, {
          method: "POST",
          headers: calendlyHeaders(body),
          body: JSON.stringify(body),
        });
        assert.equal(res.status, 200);
        await until(() => sync.calls.booking.length >= 1);
        assert.equal(sync.calls.booking[0].itemId, expected, String(utm));
      },
      { bookingTokens },
    );
  }
});

test("POST /webhooks/calendly flags a booking by a declined client", async () => {
  const sync = fakePipelineSync({
    bookingResult: {
      ok: true,
      action: "declined-booked",
      itemId: "12",
      stage: "Declined",
      closedReason: "Conflict",
    },
  });
  const mailer = fakeMailer();
  const body = CALENDLY_V2_CREATED_BODY;
  await withServer(
    sync,
    async (base) => {
      const res = await fetch(`${base}/webhooks/calendly`, {
        method: "POST",
        headers: calendlyHeaders(body),
        body: JSON.stringify(body),
      });
      assert.equal(res.status, 200);
      await until(() => mailer.calls.length >= 1);
      const mail = mailer.calls[0];
      assert.ok(mail.subject.startsWith("[DECLINED CLIENT BOOKED] "));
      assert.ok(mail.text.includes('closed as "Declined" (Conflict)'));
      assert.ok(
        mail.html.includes("closed as &quot;Declined&quot; (Conflict)"),
      );
      for (const part of [mail.text, mail.html]) {
        assert.ok(part.includes("Cancel it in Calendly"), part);
      }
    },
    { mailer },
  );
});

test("POST /webhooks/calendly reads the cancellation reason from a v2 invitee.canceled payload", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer();
  const body = {
    event: "invitee.canceled",
    payload: {
      ...CALENDLY_V2_CREATED_BODY.payload,
      status: "canceled",
      cancellation: {
        canceled_by: "Pat Example",
        reason: "scheduling conflict",
        canceler_type: "invitee",
      },
    },
  };
  await withServer(
    sync,
    async (base) => {
      const res = await fetch(`${base}/webhooks/calendly`, {
        method: "POST",
        headers: calendlyHeaders(body),
        body: JSON.stringify(body),
      });
      assert.equal(res.status, 200);
      await until(() => mailer.calls.length >= 1);

      await until(() => sync.calls.cancellation.length >= 1);
      assert.equal(
        sync.calls.cancellation[0].eventUri,
        CALENDLY_V2_CREATED_BODY.payload.uri,
      );
      const mail = mailer.calls[0];
      assert.ok(mail.subject.includes("Pat Example"), mail.subject);
      assert.ok(mail.text.includes("pat@example.com"));
      assert.ok(mail.text.includes("August 1, 2026"), mail.text);
      assert.ok(mail.text.includes("scheduling conflict"), mail.text);
    },
    { mailer },
  );
});

function fakeStageEngine({ throws = false } = {}) {
  const calls = [];
  return {
    calls,
    processNotifications: async () => {
      calls.push("run");
      if (throws) throw new Error("delta failed");
      return [];
    },
  };
}

test("POST /webhooks/graph-pipeline echoes the validationToken as text/plain without processing", async () => {
  const engine = fakeStageEngine();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await fetch(
        `${base}/webhooks/graph-pipeline?validationToken=abc%20123`,
        { method: "POST" },
      );
      assert.equal(res.status, 200);
      assert.match(res.headers.get("content-type"), /text\/plain/);
      assert.equal(await res.text(), "abc 123");
      assert.equal(engine.calls.length, 0);
    },
    { stageEngine: engine, graphClientState: "test-secret" },
  );
});

test("POST /webhooks/graph-pipeline rejects a wrong clientState with 401 before any processing", async () => {
  const engine = fakeStageEngine();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await fetch(`${base}/webhooks/graph-pipeline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          value: [{ subscriptionId: "s1", clientState: "wrong" }],
        }),
      });
      assert.equal(res.status, 401);
      assert.equal(engine.calls.length, 0);
    },
    { stageEngine: engine, graphClientState: "test-secret" },
  );
});

test("POST /webhooks/graph-pipeline rejects a batch where any entry has a bad clientState", async () => {
  const engine = fakeStageEngine();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await fetch(`${base}/webhooks/graph-pipeline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          value: [
            { subscriptionId: "s1", clientState: "test-secret" },
            { subscriptionId: "s1", clientState: "wrong" },
          ],
        }),
      });
      assert.equal(res.status, 401);
      assert.equal(engine.calls.length, 0);
    },
    { stageEngine: engine, graphClientState: "test-secret" },
  );
});

test("POST /webhooks/graph-pipeline accepts a valid batch with 202 and runs the stage engine", async () => {
  const engine = fakeStageEngine();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await fetch(`${base}/webhooks/graph-pipeline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          value: [{ subscriptionId: "s1", clientState: "test-secret" }],
        }),
      });
      assert.equal(res.status, 202);
      assert.equal(engine.calls.length, 1);
    },
    { stageEngine: engine, graphClientState: "test-secret" },
  );
});

test("POST /webhooks/graph-pipeline rejects an empty notification batch", async () => {
  const engine = fakeStageEngine();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await fetch(`${base}/webhooks/graph-pipeline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value: [] }),
      });
      assert.equal(res.status, 401);
      assert.equal(engine.calls.length, 0);
    },
    { stageEngine: engine, graphClientState: "test-secret" },
  );
});

test("POST /webhooks/graph-pipeline still returns 202 when background processing throws", async () => {
  const engine = fakeStageEngine({ throws: true });
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await fetch(`${base}/webhooks/graph-pipeline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          value: [{ subscriptionId: "s1", clientState: "test-secret" }],
        }),
      });
      assert.equal(res.status, 202);
    },
    { stageEngine: engine, graphClientState: "test-secret" },
  );
});

// ---------------------------------------------------------------------------
// Request body handling
// ---------------------------------------------------------------------------

test("JSON endpoints reject a body over the size limit with 413 JSON", async () => {
  await withServer(fakePipelineSync(), async (base) => {
    const oversized = JSON.stringify({
      firstName: "Jane",
      lastName: "Doe",
      email: "jane@example.com",
      message: "x".repeat(200_000),
    });
    const res = await fetch(`${base}/api/chat-lead`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://www.lehr-law.com",
      },
      body: oversized,
    });
    assert.equal(res.status, 413);
    assert.deepEqual(await res.json(), { error: "Invalid request body" });
  });
});

test("JSON endpoints answer 400 JSON for malformed JSON", async () => {
  await withServer(fakePipelineSync(), async (base) => {
    const res = await fetch(`${base}/api/chat-lead`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://www.lehr-law.com",
      },
      body: "{not json",
    });
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: "Invalid request body" });
  });
});

test("POST /webhooks/calendly rejects a non-numeric timestamp header with 401", async () => {
  await withServer(fakePipelineSync(), async (base) => {
    const res = await fetch(`${base}/webhooks/calendly`, {
      method: "POST",
      headers: calendlyHeaders(CALENDLY_CREATED_BODY, "not-a-number"),
      body: JSON.stringify(CALENDLY_CREATED_BODY),
    });
    assert.equal(res.status, 401);
  });
});

test("POST /webhooks/jotform rejects invalid token before buffering an oversized body", async () => {
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await postJotform(
        base,
        jotformForm({ raw: { q10_notes: "x".repeat(120 * 1024) } }),
        "wrong-token",
      );
      assert.equal(res.status, 401);
    },
    { jotformWebhookSecret: JOTFORM_SECRET },
  );
});

test("POST /webhooks/calendly rejects a payload with no event type", async () => {
  await withServer(fakePipelineSync(), async (base) => {
    const res = await fetch(`${base}/webhooks/calendly`, {
      method: "POST",
      headers: calendlyHeaders({ payload: { invitee: {} } }),
      body: JSON.stringify({ payload: { invitee: {} } }),
    });
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: "Invalid payload" });
  });
});

test("POST /webhooks/calendly rejects all deliveries when no signing key is configured", async () => {
  const sync = fakePipelineSync();
  await withServer(
    sync,
    async (base) => {
      const res = await fetch(`${base}/webhooks/calendly`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(CALENDLY_CREATED_BODY),
      });
      assert.equal(res.status, 401);
      assert.equal(sync.calls.booking.length, 0);
    },
    { calendlySigningKey: "" },
  );
});

test("the health check is not rate limited", async () => {
  await withServer(fakePipelineSync(), async (base) => {
    // Railway probes this continuously; throttling it would fail the deploy.
    // The limiter is mounted on /webhooks only, so well past its 120/min
    // budget still succeeds here.
    for (let i = 0; i < 150; i++) {
      const res = await fetch(`${base}/`);
      assert.equal(res.status, 200);
    }
  });
});

test("the webhook routes are rate limited", async () => {
  await withServer(fakePipelineSync(), async (base) => {
    const send = () =>
      fetch(`${base}/webhooks/tally`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: { fields: [] } }), // 400s, still counted
      });

    let limited = false;
    for (let i = 0; i < 130; i++) {
      const res = await send();
      if (res.status === 429) {
        limited = true;
        break;
      }
    }
    assert.equal(limited, true, "expected a 429 within 130 requests");
  });
});

// ---------------------------------------------------------------------------
// POST /api/chat-lead (Website Assistant)
// ---------------------------------------------------------------------------

const CHAT_LEAD_BODY = {
  firstName: "Jane",
  lastName: "Doe",
  email: "jane@example.com",
  phone: "(415) 555-0100",
  serviceCode: "TRUST_PACKAGE",
  topic: "fees",
  referringUrl: "https://www.lehr-law.com/living-trusts.html",
  submissionId: "chat-001",
  message: "Interested in a living trust package.",
  website: "",
};

test("OPTIONS /api/chat-lead returns 204 for allowed origin and 403 for disallowed origin", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer();
  const clio = fakeClioGrowClient();

  await withServer(
    sync,
    async (base) => {
      const allowed = await fetch(`${base}/api/chat-lead`, {
        method: "OPTIONS",
        headers: { Origin: "https://www.lehr-law.com" },
      });
      assert.equal(allowed.status, 204);
      assert.equal(
        allowed.headers.get("access-control-allow-origin"),
        "https://www.lehr-law.com",
      );
      assert.equal(
        allowed.headers.get("access-control-allow-methods"),
        "POST, OPTIONS",
      );
      assert.equal(
        allowed.headers.get("access-control-allow-headers"),
        "Content-Type",
      );
      assert.match(allowed.headers.get("vary") || "", /Origin/);

      const disallowed = await fetch(`${base}/api/chat-lead`, {
        method: "OPTIONS",
        headers: { Origin: "https://evil.example" },
      });
      assert.equal(disallowed.status, 403);
      assert.deepEqual(await disallowed.json(), {
        error: "Origin not allowed",
      });
      assert.equal(disallowed.headers.get("access-control-allow-origin"), null);

      const postMissingOrigin = await fetch(`${base}/api/chat-lead`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(CHAT_LEAD_BODY),
      });
      assert.equal(postMissingOrigin.status, 403);
      assert.deepEqual(await postMissingOrigin.json(), {
        error: "Origin not allowed",
      });

      const postDisallowedOrigin = await fetch(`${base}/api/chat-lead`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://evil.example",
        },
        body: JSON.stringify(CHAT_LEAD_BODY),
      });
      assert.equal(postDisallowedOrigin.status, 403);
      assert.equal(mailer.calls.length, 0);
      assert.equal(clio.calls.length, 0);
      assert.equal(sync.calls.chat.length, 0);
    },
    { mailer, clioGrowClient: clio },
  );
});

test("POST /api/chat-lead supports comma-separated CHAT_ALLOWED_ORIGINS and wildcard", async () => {
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const localRes = await fetch(`${base}/api/chat-lead`, {
        method: "OPTIONS",
        headers: { Origin: "http://localhost:5173" },
      });
      assert.equal(localRes.status, 204);
      assert.equal(
        localRes.headers.get("access-control-allow-origin"),
        "http://localhost:5173",
      );
    },
    { chatAllowedOrigins: "https://www.lehr-law.com, http://localhost:5173" },
  );

  await withServer(
    fakePipelineSync(),
    async (base) => {
      const noOriginRes = await fetch(`${base}/api/chat-lead`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(CHAT_LEAD_BODY),
      });
      assert.equal(noOriginRes.status, 200);
    },
    { chatAllowedOrigins: "*" },
  );
});

test("POST /api/chat-lead returns 200, emails Michael, submits to Clio Grow, and syncs SharePoint", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer();
  const clioRequests = [];
  const clioGrowClient = createClioGrowClient({
    inboxToken: "test-clio-inbox-token",
    retryDelayMs: 0,
    fetchImpl: async (url, init) => {
      clioRequests.push({ url, init });
      return { ok: true, status: 201, text: async () => "" };
    },
  });

  await withServer(
    sync,
    async (base) => {
      const res = await fetch(`${base}/api/chat-lead`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://www.lehr-law.com",
        },
        body: JSON.stringify({
          ...CHAT_LEAD_BODY,
          firstName: "Jane <script>",
          lastName: 'O\'Connor & "Co"',
          message: "Need <trust> advice\nLine 2",
        }),
      });
      assert.equal(res.status, 200);
      assert.equal(
        res.headers.get("access-control-allow-origin"),
        "https://www.lehr-law.com",
      );
      assert.match(res.headers.get("vary") || "", /Origin/);
      assert.deepEqual(await res.json(), {
        ok: true,
        submissionId: "chat-001",
      });

      assert.equal(clioRequests.length, 1);
      assert.equal(clioRequests[0].url, "https://grow.clio.com/inbox_leads");
      const clioBody = JSON.parse(clioRequests[0].init.body);
      assert.equal(clioBody.inbox_lead_token, "test-clio-inbox-token");
      assert.deepEqual(clioBody.inbox_lead, {
        from_first: "Jane <script>",
        from_last: 'O\'Connor & "Co"',
        from_email: "jane@example.com",
        from_phone: "(415) 555-0100",
        from_message:
          "Service: Complete Living Trust Package\nTopic: fees\n\nNeed <trust> advice\nLine 2",
        referring_url: "https://www.lehr-law.com/living-trusts.html",
        from_source: "Website Assistant",
      });

      assert.equal(mailer.calls.length, 1);
      const mail = mailer.calls[0];
      assert.equal(mail.to, "michael@lehr-law.com");
      assert.ok(mail.subject.includes("[Website Assistant]"), mail.subject);
      assert.ok(
        mail.subject.includes("Complete Living Trust Package"),
        mail.subject,
      );
      assert.equal(/[\r\n]/.test(mail.subject), false);
      assert.equal(mail.html.includes("<script>"), false);
      assert.ok(mail.html.includes("Jane &lt;script&gt;"));
      assert.ok(mail.html.includes("O&#39;Connor &amp; &quot;Co&quot;"));
      assert.ok(mail.html.includes("Need &lt;trust&gt; advice<br/>Line 2"));

      assert.equal(sync.calls.chat.length, 1);
      assert.deepEqual(sync.calls.chat[0], {
        submissionId: "chat-001",
        firstName: "Jane <script>",
        lastName: 'O\'Connor & "Co"',
        email: "jane@example.com",
        phone: "(415) 555-0100",
        service: "Complete Living Trust Package",
        topic: "fees",
      });
    },
    { mailer, clioGrowClient },
  );
});

test("POST /api/chat-lead sanitizes unsafe referringUrl, generates submissionId, and respects chatSharepointSync=false", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer();
  const clio = fakeClioGrowClient();

  await withServer(
    sync,
    async (base) => {
      const payload = { ...CHAT_LEAD_BODY };
      delete payload.submissionId;
      payload.referringUrl = "javascript:alert(1)";
      delete payload.serviceCode;

      const res = await fetch(`${base}/api/chat-lead`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://www.lehr-law.com",
        },
        body: JSON.stringify(payload),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.ok, true);
      assert.match(body.submissionId, /^[0-9a-f-]{36}$/i);
      assert.equal(clio.calls[0].referringUrl, "https://www.lehr-law.com/");
      assert.equal(mailer.calls.length, 1);
      assert.ok(
        mailer.calls[0].subject.includes("Not sure yet / another need"),
      );
      assert.equal(sync.calls.chat.length, 0);
    },
    { mailer, clioGrowClient: clio, chatSharepointSync: false },
  );
});

test("POST /api/chat-lead rejects invalid payload with 400", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer();
  const clio = fakeClioGrowClient();

  await withServer(
    sync,
    async (base) => {
      const res = await fetch(`${base}/api/chat-lead`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://www.lehr-law.com",
        },
        body: JSON.stringify({
          firstName: "Jane",
          lastName: "Doe",
          email: "",
          phone: "123",
          message: "Hi",
        }),
      });
      assert.equal(res.status, 400);
      assert.deepEqual(await res.json(), { error: "Invalid payload" });
      assert.equal(mailer.calls.length, 0);
      assert.equal(clio.calls.length, 0);
      assert.equal(sync.calls.chat.length, 0);
    },
    { mailer, clioGrowClient: clio },
  );
});

test("POST /api/chat-lead accepts phone-only lead with empty email", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer();
  const clio = fakeClioGrowClient();

  await withServer(
    sync,
    async (base) => {
      const res = await fetch(`${base}/api/chat-lead`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://www.lehr-law.com",
        },
        body: JSON.stringify({
          firstName: "Jane",
          lastName: "Doe",
          email: "",
          phone: "(415) 555-0100",
          serviceCode: "WILL_ONLY",
          message: "Please call me back.",
        }),
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.ok, true);
      assert.ok(data.submissionId);

      assert.equal(mailer.calls.length, 1);
      assert.equal(mailer.calls[0].html.includes('href="mailto:"'), false);
      assert.ok(mailer.calls[0].text.includes("(415) 555-0100"));

      assert.equal(clio.calls.length, 1);
      assert.equal(clio.calls[0].email, "");
      assert.equal(clio.calls[0].phone, "(415) 555-0100");
      assert.equal(
        clio.calls[0].message,
        "Service: Will Only\n\nPlease call me back.",
      );

      assert.equal(sync.calls.chat.length, 1);
      assert.equal(sync.calls.chat[0].email, "");
    },
    { mailer, clioGrowClient: clio },
  );
});

test("POST /api/chat-lead still returns 200 and alerts Michael when SharePoint sync throws", async () => {
  const sync = fakePipelineSync({ chatThrows: true });
  const mailer = fakeMailer();
  const clio = fakeClioGrowClient();

  await withServer(
    sync,
    async (base) => {
      const res = await fetch(`${base}/api/chat-lead`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://www.lehr-law.com",
        },
        body: JSON.stringify(CHAT_LEAD_BODY),
      });
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), {
        ok: true,
        submissionId: "chat-001",
      });
      assert.equal(clio.calls.length, 1);
      assert.equal(mailer.calls.length, 2);
      assert.ok(
        mailer.calls.some((c) =>
          c.subject.startsWith("[ALERT] SharePoint sync failed"),
        ),
      );
    },
    { mailer, clioGrowClient: clio },
  );
});

test("POST /api/chat-lead returns 200 and alerts Michael when Clio Grow throws", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer();
  const clioGrowClient = createClioGrowClient({
    inboxToken: "super-secret-clio-token",
    retryDelayMs: 0,
    fetchImpl: async () => ({
      ok: false,
      status: 503,
      text: async () =>
        "<html><body><b>503 Bad Gateway</b> token super-secret-clio-token</body></html>",
    }),
  });

  await withServer(
    sync,
    async (base) => {
      const res = await fetch(`${base}/api/chat-lead`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://www.lehr-law.com",
        },
        body: JSON.stringify({
          ...CHAT_LEAD_BODY,
          firstName: "Jane <script>",
        }),
      });
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), {
        ok: true,
        submissionId: "chat-001",
      });

      assert.equal(mailer.calls.length, 2);
      const leadEmail = mailer.calls.find((c) =>
        c.subject.includes("[Website Assistant]"),
      );
      const alertEmail = mailer.calls.find((c) =>
        c.subject.startsWith("[ALERT] Clio Grow sync failed"),
      );
      assert.ok(leadEmail, "expected lead email to Michael");
      assert.ok(alertEmail, "expected Clio Grow failure alert email");
      assert.equal(alertEmail.to, "michael@lehr-law.com");
      assert.equal(/[\r\n]/.test(alertEmail.subject), false);
      assert.equal(alertEmail.text.includes("super-secret-clio-token"), false);
      assert.equal(
        alertEmail.subject.includes("super-secret-clio-token"),
        false,
      );
      assert.ok(alertEmail.html, "expected HTML body on Clio Grow alert email");
      assert.equal(alertEmail.html.includes("<script>"), false);
      assert.equal(alertEmail.html.includes("<b>503 Bad Gateway</b>"), false);
      assert.equal(alertEmail.html.includes("super-secret-clio-token"), false);
      assert.ok(alertEmail.html.includes("Jane &lt;script&gt;"));
      assert.ok(alertEmail.html.includes("&lt;b&gt;503 Bad Gateway&lt;/b&gt;"));
      assert.ok(alertEmail.html.includes("jane@example.com"));
    },
    { mailer, clioGrowClient },
  );
});

test("POST /api/chat-lead returns 502 when both email and Clio Grow fail", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer({ ok: false, error: "Graph unavailable" });
  const clio = fakeClioGrowClient({ throws: true });

  await withServer(
    sync,
    async (base) => {
      const res = await fetch(`${base}/api/chat-lead`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://www.lehr-law.com",
        },
        body: JSON.stringify(CHAT_LEAD_BODY),
      });
      assert.equal(res.status, 502);
      assert.deepEqual(await res.json(), { error: "Delivery failed" });
    },
    { mailer, clioGrowClient: clio },
  );

  // Also returns 502 when Clio Grow is skipped (token unset) while email fails
  await withServer(
    sync,
    async (base) => {
      const res = await fetch(`${base}/api/chat-lead`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://www.lehr-law.com",
        },
        body: JSON.stringify(CHAT_LEAD_BODY),
      });
      assert.equal(res.status, 502);
      assert.deepEqual(await res.json(), { error: "Delivery failed" });
    },
    {
      mailer: fakeMailer({ ok: false }),
      clioGrowClient: fakeClioGrowClient({ skipped: true }),
    },
  );

  // Returns 200 if Clio Grow succeeds even when email fails
  await withServer(
    sync,
    async (base) => {
      const res = await fetch(`${base}/api/chat-lead`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://www.lehr-law.com",
        },
        body: JSON.stringify(CHAT_LEAD_BODY),
      });
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), {
        ok: true,
        submissionId: "chat-001",
      });
    },
    {
      mailer: fakeMailer({ ok: false }),
      clioGrowClient: fakeClioGrowClient(),
    },
  );
});

test("POST /api/chat-lead drops honeypot submissions silently without email, Clio, or SharePoint calls", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer();
  const clio = fakeClioGrowClient();

  await withServer(
    sync,
    async (base) => {
      const res = await fetch(`${base}/api/chat-lead`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://www.lehr-law.com",
        },
        body: JSON.stringify({
          ...CHAT_LEAD_BODY,
          website: " https://spam.example ",
        }),
      });
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), {
        ok: true,
        submissionId: "chat-001",
      });
      assert.equal(mailer.calls.length, 0);
      assert.equal(clio.calls.length, 0);
      assert.equal(sync.calls.chat.length, 0);
    },
    { mailer, clioGrowClient: clio },
  );
});

test("POST /api/chat-lead rate limits bursts after configured chatRateLimit", async () => {
  const sync = fakePipelineSync();
  await withServer(
    sync,
    async (base) => {
      const opts = await fetch(`${base}/api/chat-lead`, {
        method: "OPTIONS",
        headers: { Origin: "https://www.lehr-law.com" },
      });
      assert.equal(opts.status, 204);

      const post = (body = CHAT_LEAD_BODY) =>
        fetch(`${base}/api/chat-lead`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "https://www.lehr-law.com",
          },
          body: typeof body === "string" ? body : JSON.stringify(body),
        });

      const r1 = await post();
      assert.equal(r1.status, 200);

      // Malformed JSON still hits chatLimiter before express.json rejects it
      const r2 = await post("{not json");
      assert.equal(r2.status, 400);

      const r3 = await post();
      assert.equal(r3.status, 429);
      assert.deepEqual(await r3.json(), { error: "Too many requests" });
      assert.equal(
        r3.headers.get("access-control-allow-origin"),
        "https://www.lehr-law.com",
      );
    },
    { chatRateLimit: 2 },
  );
});

// ---------------------------------------------------------------------------
// POST /webhooks/jotform
// ---------------------------------------------------------------------------
const JOTFORM_RAW = require("./lib/fixtures/jotform-raw-request.json");
const JOTFORM_SECRET = "test-jotform-secret";
const JOTFORM_FORM_ID = "261987912769074";

function jotformForm({ formID = JOTFORM_FORM_ID, raw = {} } = {}) {
  const form = new FormData();
  form.set("formID", formID);
  form.set("submissionID", "jf-001");
  form.set("rawRequest", JSON.stringify({ ...JOTFORM_RAW, ...raw }));
  return form;
}

function postJotform(base, body, token = JOTFORM_SECRET, headers = {}) {
  const query = token === null ? "" : `?token=${encodeURIComponent(token)}`;
  return fetch(`${base}/webhooks/jotform${query}`, {
    method: "POST",
    headers,
    body,
  });
}

test("POST /webhooks/jotform with a valid token syncs, emails Michael and submits to Clio Grow", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer();
  const clio = fakeClioGrowClient();
  await withServer(
    sync,
    async (base) => {
      const res = await postJotform(base, jotformForm());
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { ok: true, submissionId: "jf-001" });
      await until(() => mailer.calls.length >= 1 && clio.calls.length >= 1);

      assert.equal(sync.calls.tally.length, 1);
      assert.equal(sync.calls.tally[0].email, "test.person@example.invalid");
      assert.equal(sync.calls.tally[0].service, "Will Only");

      const michael = mailer.calls[0];
      assert.ok(michael.text.includes("Spouse/partner: Sample Spouse"));
      assert.ok(!michael.text.includes("Meeting format"));
      assert.ok(
        michael.text.includes("Lead source: Website - Consultation Form"),
      );
      const referral = "How they heard about Michael: Search engine";
      assert.ok(michael.text.includes(referral));
      assert.ok(clio.calls[0].message.includes(referral));
      assert.ok(
        michael.text.includes(
          "Services: Will Only, Something not in the contract",
        ),
      );

      assert.equal(clio.calls[0].source, "Website Consultation Request");
      assert.equal(clio.calls[0].phone, "(415) 555-0100");
      assert.ok(
        clio.calls[0].message.includes("Spouse/partner: Sample Spouse"),
      );
      assert.ok(clio.calls[0].message.includes("Fake note for testing."));
    },
    { mailer, clioGrowClient: clio, jotformWebhookSecret: JOTFORM_SECRET },
  );
});

test("POST /webhooks/jotform rejects a wrong token with 401", async () => {
  const sync = fakePipelineSync();
  await withServer(
    sync,
    async (base) => {
      for (const token of ["wrong-token-value-x", "short", null]) {
        const res = await postJotform(base, jotformForm(), token);
        assert.equal(res.status, 401, `token ${token}`);
      }
      assert.equal(sync.calls.tally.length, 0);
    },
    { jotformWebhookSecret: JOTFORM_SECRET },
  );
});

test("POST /webhooks/jotform rejects every request with 401 when the secret is unset", async () => {
  const sync = fakePipelineSync();
  await withServer(
    sync,
    async (base) => {
      for (const token of ["", "anything", null]) {
        const res = await postJotform(base, jotformForm(), token);
        assert.equal(res.status, 401);
      }
      assert.equal(sync.calls.tally.length, 0);
    },
    { jotformWebhookSecret: "" },
  );
});

test("POST /webhooks/jotform rejects an unknown formID with 400", async () => {
  const sync = fakePipelineSync();
  await withServer(
    sync,
    async (base) => {
      const res = await postJotform(base, jotformForm({ formID: "999" }));
      assert.equal(res.status, 400);
      assert.equal(sync.calls.tally.length, 0);
    },
    { jotformWebhookSecret: JOTFORM_SECRET },
  );
});

test("POST /webhooks/jotform rejects a wrong form_source with 400", async () => {
  const sync = fakePipelineSync();
  await withServer(
    sync,
    async (base) => {
      const res = await postJotform(
        base,
        jotformForm({ raw: { q11_form_source: "somewhere-else" } }),
      );
      assert.equal(res.status, 400);
      assert.equal(sync.calls.tally.length, 0);
    },
    { jotformWebhookSecret: JOTFORM_SECRET },
  );
});

test("POST /webhooks/jotform returns 400 JSON for a non-multipart or malformed body", async () => {
  const sync = fakePipelineSync();
  await withServer(
    sync,
    async (base) => {
      const plain = await postJotform(base, "garbage", JOTFORM_SECRET, {
        "Content-Type": "text/plain",
      });
      assert.equal(plain.status, 400);
      assert.ok((await plain.json()).error);

      const broken = await postJotform(base, "garbage", JOTFORM_SECRET, {
        "Content-Type": "multipart/form-data; boundary=nope",
      });
      assert.equal(broken.status, 400);
      assert.ok((await broken.json()).error);

      const noRaw = new FormData();
      noRaw.set("formID", JOTFORM_FORM_ID);
      noRaw.set("submissionID", "jf-001");
      const missing = await postJotform(base, noRaw);
      assert.equal(missing.status, 400);
      assert.ok((await missing.json()).error);

      assert.equal(sync.calls.tally.length, 0);
    },
    { jotformWebhookSecret: JOTFORM_SECRET },
  );
});

test("POST /webhooks/jotform returns 413 JSON for an oversized body", async () => {
  const sync = fakePipelineSync();
  await withServer(
    sync,
    async (base) => {
      const res = await postJotform(
        base,
        jotformForm({ raw: { q10_notes: "x".repeat(120 * 1024) } }),
      );
      assert.equal(res.status, 413);
      assert.ok((await res.json()).error);
      assert.equal(sync.calls.tally.length, 0);
    },
    { jotformWebhookSecret: JOTFORM_SECRET },
  );
});

test("POST /webhooks/jotform skips Clio Grow when the pipeline reports no-op-duplicate", async () => {
  const sync = fakePipelineSync({ tallyDuplicate: true });
  const mailer = fakeMailer();
  const clio = fakeClioGrowClient();
  await withServer(
    sync,
    async (base) => {
      const res = await postJotform(base, jotformForm());
      assert.equal(res.status, 200);
      await until(() => mailer.calls.length >= 1);
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.equal(sync.calls.tally.length, 1);
      assert.equal(clio.calls.length, 0);
    },
    { mailer, clioGrowClient: clio, jotformWebhookSecret: JOTFORM_SECRET },
  );
});

test("POST /webhooks/jotform emails a Clio Grow failure alert with HTML-escaped values", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer();
  const clio = fakeClioGrowClient({ throws: true, status: 500 });
  await withServer(
    sync,
    async (base) => {
      const res = await postJotform(
        base,
        jotformForm({ raw: { q7_spouseName: "<b>x</b>" } }),
      );
      assert.equal(res.status, 200);
      await until(() => mailer.calls.length >= 2);

      const alert = mailer.calls.find((c) =>
        c.subject.includes("Clio Grow sync failed"),
      );
      assert.ok(alert, "expected a Clio Grow failure alert");
      assert.ok(alert.subject.includes("Jotform submission jf-001"));
      for (const call of mailer.calls) {
        assert.ok(!(call.html || "").includes("<b>x</b>"));
      }
      const michael = mailer.calls.find((c) => c !== alert);
      assert.ok(michael.html.includes("Spouse/partner: &lt;b&gt;x&lt;/b&gt;"));
    },
    { mailer, clioGrowClient: clio, jotformWebhookSecret: JOTFORM_SECRET },
  );
});

// Contact values from the fixture: none of them may appear in a rejection
// alert, which is built from a payload that failed validation.
const JOTFORM_PII = [
  JOTFORM_RAW.q3_fullName.first,
  JOTFORM_RAW.q3_fullName.last,
  JOTFORM_RAW.q4_email,
  JOTFORM_RAW.q5_phoneNumber.full,
];

function assertNoJotformPii(call) {
  const blob = `${call.subject}\n${call.text || ""}\n${call.html || ""}`;
  for (const value of JOTFORM_PII) {
    assert.ok(!blob.includes(value), `alert leaked "${value}"`);
  }
}

// Wraps the shared logger's child() so a test can see the error lines a
// route writes, then restores it.
async function captureErrorLogs(fn) {
  const { logger } = require("./lib/logger");
  const errors = [];
  const originalChild = logger.child;
  logger.child = function (...args) {
    const child = originalChild.apply(this, args);
    const originalError = child.error.bind(child);
    child.error = (...logArgs) => {
      errors.push(logArgs);
      return originalError(...logArgs);
    };
    return child;
  };
  try {
    await fn(errors);
  } finally {
    logger.child = originalChild;
  }
}

test("POST /webhooks/jotform alerts Michael, without contact details, when a token-valid payload is malformed", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer();
  await withServer(
    sync,
    async (base) => {
      const form = new FormData();
      form.set("submissionID", "jf-001");
      form.set("rawRequest", JSON.stringify(JOTFORM_RAW));
      const res = await postJotform(base, form);
      assert.equal(res.status, 400);
      await until(() => mailer.calls.length >= 1);
      const alert = mailer.calls[0];
      assert.equal(alert.to, "michael@lehr-law.com");
      assert.ok(alert.subject.includes("malformed payload"));
      assert.ok(alert.text.includes("jf-001"));
      assert.ok(alert.text.includes("Jotform form's settings"));
      assertNoJotformPii(alert);
      assert.equal(sync.calls.tally.length, 0);
    },
    { mailer, jotformWebhookSecret: JOTFORM_SECRET },
  );
});

test("POST /webhooks/jotform alerts Michael, without contact details, on an unknown formID", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer();
  await withServer(
    sync,
    async (base) => {
      const res = await postJotform(base, jotformForm({ formID: "999" }));
      assert.equal(res.status, 400);
      await until(() => mailer.calls.length >= 1);
      const alert = mailer.calls[0];
      assert.equal(alert.to, "michael@lehr-law.com");
      assert.ok(alert.subject.includes("unknown formID"));
      assert.ok(alert.text.includes("999"));
      assert.ok(alert.text.includes("jf-001"));
      assert.ok(alert.html.includes("999"));
      assertNoJotformPii(alert);
    },
    { mailer, jotformWebhookSecret: JOTFORM_SECRET },
  );
});

test("POST /webhooks/jotform alerts Michael, without contact details, on a form_source mismatch", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer();
  await withServer(
    sync,
    async (base) => {
      const res = await postJotform(
        base,
        jotformForm({ raw: { q11_form_source: "somewhere-else" } }),
      );
      assert.equal(res.status, 400);
      await until(() => mailer.calls.length >= 1);
      const alert = mailer.calls[0];
      assert.equal(alert.to, "michael@lehr-law.com");
      assert.ok(alert.subject.includes("form_source mismatch"));
      assert.ok(alert.text.includes("somewhere-else"));
      assert.ok(alert.text.includes("jf-001"));
      assertNoJotformPii(alert);
    },
    { mailer, jotformWebhookSecret: JOTFORM_SECRET },
  );
});

test("POST /webhooks/jotform sends no alert for a bad token or an unparseable body", async () => {
  const sync = fakePipelineSync();
  const mailer = fakeMailer();
  await withServer(
    sync,
    async (base) => {
      const bad = await postJotform(
        base,
        jotformForm({ formID: "999" }),
        "wrong-token-value-x",
      );
      assert.equal(bad.status, 401);
      const plain = await postJotform(base, "garbage", JOTFORM_SECRET, {
        "Content-Type": "text/plain",
      });
      assert.equal(plain.status, 400);
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.equal(mailer.calls.length, 0);
    },
    { mailer, jotformWebhookSecret: JOTFORM_SECRET },
  );
});

test("POST /webhooks/jotform accepts the trimmed token when the secret has a trailing newline", async () => {
  const sync = fakePipelineSync();
  await withServer(
    sync,
    async (base) => {
      const res = await postJotform(base, jotformForm());
      assert.equal(res.status, 200);
    },
    { jotformWebhookSecret: `${JOTFORM_SECRET}\n` },
  );
});

test("Clio Grow failure alert says the notification also failed, and logs total delivery failure, when Michael's email failed", async () => {
  await captureErrorLogs(async (errors) => {
    const sync = fakePipelineSync();
    const mailer = fakeMailer({ ok: false });
    const clio = fakeClioGrowClient({ throws: true, status: 500 });
    await withServer(
      sync,
      async (base) => {
        const res = await postJotform(base, jotformForm());
        assert.equal(res.status, 200);
        await until(() =>
          errors.some(
            (args) => args[1] === "all contact lead delivery targets failed",
          ),
        );
        const total = errors.find(
          (args) => args[1] === "all contact lead delivery targets failed",
        );
        assert.deepEqual(total[0], { submissionId: "jf-001" });
        const alert = mailer.calls.find((c) =>
          c.subject.includes("Clio Grow sync failed"),
        );
        assert.ok(alert, "expected a Clio Grow failure alert");
        for (const body of [alert.text, alert.html]) {
          assert.ok(!body.includes("already sent"));
          assert.ok(body.includes("notification for this lead also failed"));
        }
      },
      { mailer, clioGrowClient: clio, jotformWebhookSecret: JOTFORM_SECRET },
    );
  });
});

test("Clio Grow failure alert says the notification already sent when Michael's email succeeded", async () => {
  await captureErrorLogs(async (errors) => {
    const sync = fakePipelineSync();
    const mailer = fakeMailer();
    const clio = fakeClioGrowClient({ throws: true, status: 500 });
    await withServer(
      sync,
      async (base) => {
        const res = await postJotform(base, jotformForm());
        assert.equal(res.status, 200);
        await until(() =>
          mailer.calls.some((c) => c.subject.includes("Clio Grow sync failed")),
        );
        const alert = mailer.calls.find((c) =>
          c.subject.includes("Clio Grow sync failed"),
        );
        assert.ok(alert.text.includes("already sent"));
        assert.ok(alert.html.includes("already sent"));
        assert.ok(
          !errors.some(
            (args) => args[1] === "all contact lead delivery targets failed",
          ),
        );
      },
      { mailer, clioGrowClient: clio, jotformWebhookSecret: JOTFORM_SECRET },
    );
  });
});

test("a duplicate lead with a failed notification email is not logged as a total delivery failure", async () => {
  await captureErrorLogs(async (errors) => {
    const sync = fakePipelineSync({ tallyDuplicate: true });
    const mailer = fakeMailer({ ok: false });
    await withServer(
      sync,
      async (base) => {
        const res = await postJotform(base, jotformForm());
        assert.equal(res.status, 200);
        await until(() => mailer.calls.length >= 1);
        await new Promise((resolve) => setTimeout(resolve, 50));
        assert.ok(
          !errors.some(
            (args) => args[1] === "all contact lead delivery targets failed",
          ),
        );
      },
      { mailer, jotformWebhookSecret: JOTFORM_SECRET },
    );
  });
});

// ---------------------------------------------------------------------------
// One-click approval: /approve/:itemId and the Approve link in Michael's email
// ---------------------------------------------------------------------------
const { createApprovalTokens } = require("./lib/approval-token");

const APPROVAL_LEAD = {
  itemId: "1",
  firstName: "<i>Jane</i>",
  lastName: "Doe",
  email: "jane@example.com",
  service: "Will Only",
  stage: "New Inquiry",
  bookingLinkSentAt: null,
  bookingLinkSentBy: null,
};

function approvalHarness({ lead = APPROVAL_LEAD, result, now } = {}) {
  const tokens = createApprovalTokens({
    secret: "test-approval-secret",
    ...(now ? { now } : {}),
  });
  const sendCalls = [];
  const bookingApproval = {
    sendBookingLink: async (itemId, options) => {
      sendCalls.push({ itemId, ...options });
      return (
        result || { status: "sent", lead, sentAt: "2026-12-07T18:00:00.000Z" }
      );
    },
  };
  const sync = {
    ...fakePipelineSync(),
    getLeadForApproval: async () => (lead ? { ...lead } : null),
  };
  return {
    tokens,
    sendCalls,
    sync,
    approval: { tokens, baseUrl: "http://example.test", bookingApproval },
  };
}

function approvePath(tokens, itemId = "1") {
  const { exp, sig } = tokens.sign(itemId);
  return `/approve/${itemId}?exp=${exp}&sig=${sig}`;
}

function assertPrivateHeaders(res) {
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal(res.headers.get("x-robots-tag"), "noindex");
  assert.equal(res.headers.get("referrer-policy"), "no-referrer");
}

test("GET /approve/:id with a valid sig shows the confirm page and does not send", async () => {
  const h = approvalHarness();
  await withServer(
    h.sync,
    async (base) => {
      const res = await fetch(base + approvePath(h.tokens));
      assert.equal(res.status, 200);
      assertPrivateHeaders(res);
      const body = await res.text();
      assert.ok(body.includes("&lt;i&gt;Jane&lt;/i&gt; Doe"));
      assert.ok(body.includes('<form method="post"'));
      assert.equal(h.sendCalls.length, 0);
    },
    { approval: h.approval },
  );
});

test("GET /approve/:id for a lead already sent shows when, with no form", async () => {
  const h = approvalHarness({
    lead: {
      ...APPROVAL_LEAD,
      bookingLinkSentAt: "2026-12-06T10:00:00.000Z",
      bookingLinkSentBy: "Auto",
    },
  });
  await withServer(
    h.sync,
    async (base) => {
      const body = await (await fetch(base + approvePath(h.tokens))).text();
      assert.ok(body.includes("2026-12-06T10:00:00.000Z"));
      assert.ok(!body.includes("<form"));
    },
    { approval: h.approval },
  );
});

test("POST /approve/:id with a valid sig sends with by Michael", async () => {
  const h = approvalHarness();
  await withServer(
    h.sync,
    async (base) => {
      const res = await fetch(base + approvePath(h.tokens), { method: "POST" });
      assert.equal(res.status, 200);
      assertPrivateHeaders(res);
      assert.match(await res.text(), /Booking link sent/);
      assert.equal(h.sendCalls.length, 1);
      assert.equal(h.sendCalls[0].itemId, "1");
      assert.equal(h.sendCalls[0].by, "Michael");
      const email = h.sendCalls[0].buildEmail(
        APPROVAL_LEAD,
        "https://calendly.com/d/x",
      );
      assert.equal(email.to, "jane@example.com");
      assert.equal(
        email.subject,
        "Choose a time for your consultation with Michael Lehr",
      );
      assert.ok(email.text.includes("https://calendly.com/d/x"));
    },
    { approval: h.approval },
  );
});

test("second POST /approve/:id shows already sent", async () => {
  const h = approvalHarness({
    result: {
      status: "already-sent",
      lead: APPROVAL_LEAD,
      sentAt: "2026-12-06T10:00:00.000Z",
      sentBy: "Michael",
    },
  });
  await withServer(
    h.sync,
    async (base) => {
      const res = await fetch(base + approvePath(h.tokens), { method: "POST" });
      assert.equal(res.status, 200);
      const body = await res.text();
      assert.match(body, /already sent/i);
      assert.ok(body.includes("2026-12-06T10:00:00.000Z"));
    },
    { approval: h.approval },
  );
});

test("POST /approve/:id reports a failed send with 502 so Michael can retry", async () => {
  const h = approvalHarness({
    result: { status: "failed", lead: APPROVAL_LEAD, stage: "calendly" },
  });
  await withServer(
    h.sync,
    async (base) => {
      const res = await fetch(base + approvePath(h.tokens), { method: "POST" });
      assert.equal(res.status, 502);
      assert.match(await res.text(), /try again/i);
    },
    { approval: h.approval },
  );
});

test("approve routes reject a bad sig with 403 and an expired one with 410, revealing nothing", async () => {
  const h = approvalHarness();
  const old = createApprovalTokens({
    secret: "test-approval-secret",
    now: () => 0,
  });
  await withServer(
    h.sync,
    async (base) => {
      const { exp } = h.tokens.sign("1");
      for (const method of ["GET", "POST"]) {
        const bad = await fetch(
          `${base}/approve/1?exp=${exp}&sig=${"0".repeat(64)}`,
          { method },
        );
        assert.equal(bad.status, 403);
        assertPrivateHeaders(bad);
        assert.ok(!(await bad.text()).includes("Jane"));

        const expired = await fetch(base + approvePath(old), { method });
        assert.equal(expired.status, 410);
        assert.ok(!(await expired.text()).includes("Jane"));
      }
      assert.equal(h.sendCalls.length, 0);
    },
    { approval: h.approval },
  );
});

test("GET /approve/:id for a deleted item returns 404", async () => {
  const h = approvalHarness({ lead: null });
  await withServer(
    h.sync,
    async (base) => {
      const res = await fetch(base + approvePath(h.tokens));
      assert.equal(res.status, 404);
    },
    { approval: h.approval },
  );
});

test("approve routes 404 when approval is not configured", async () => {
  const h = approvalHarness();
  await withServer(
    h.sync,
    async (base) => {
      const res = await fetch(base + approvePath(h.tokens));
      assert.equal(res.status, 404);
    },
    { approval: null },
  );
});

test("new-lead email to Michael carries a signed Approve link when sync created an item", async () => {
  const h = approvalHarness();
  const mailer = fakeMailer();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      await postJotform(base, jotformForm());
      await until(() => mailer.calls.length >= 1);
      const michael = mailer.calls[0];
      const match = michael.text.match(
        /http:\/\/example\.test\/approve\/1\?exp=(\d+)&sig=([0-9a-f]+)/,
      );
      assert.ok(match, "approve link in text body");
      assert.equal(h.tokens.verify("1", match[1], match[2]), "ok");
      assert.ok(
        michael.html.includes(
          `href="http://example.test/approve/1?exp=${match[1]}&amp;sig=${match[2]}"`,
        ),
      );
    },
    { mailer, approval: h.approval, jotformWebhookSecret: JOTFORM_SECRET },
  );
});

test("no Approve link for flagged-multiple or a failed sync; Michael is told to send it by hand", async () => {
  for (const overrides of [
    { tallyFlagsMultiple: true },
    { tallyThrows: true },
  ]) {
    const h = approvalHarness();
    const mailer = fakeMailer();
    await withServer(
      fakePipelineSync(overrides),
      async (base) => {
        await postJotform(base, jotformForm());
        await until(() =>
          mailer.calls.some((m) => m.subject.includes("New message")),
        );
        const michael = mailer.calls.find((m) =>
          m.subject.includes("New message"),
        );
        assert.ok(!michael.text.includes("/approve/"));
        assert.ok(michael.text.includes("send the booking link by hand"));
      },
      { mailer, approval: h.approval, jotformWebhookSecret: JOTFORM_SECRET },
    );
  }
});

test("with approval off, Michael's email has no booking-link block", async () => {
  const mailer = fakeMailer();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      await postJotform(base, jotformForm());
      await until(() => mailer.calls.length >= 1);
      const michael = mailer.calls[0];
      assert.ok(!/booking link/i.test(michael.text));
      assert.ok(!/booking link/i.test(michael.html));
    },
    { mailer, approval: null, jotformWebhookSecret: JOTFORM_SECRET },
  );
});

// ---------------------------------------------------------------------------
// Auto-send for Jotform requests whose only service is the trust package
// ---------------------------------------------------------------------------
const TRUST = "Complete Living Trust Package";
const AUTO_URL = "https://calendly.com/d/auto-123";

// A bookingApproval fake that really sends through the given mailer, so the
// client email the server builds can be inspected.
function autoHarness(mailer, { status = "sent" } = {}) {
  const tokens = createApprovalTokens({ secret: "test-approval-secret" });
  const sendCalls = [];
  const bookingApproval = {
    sendBookingLink: async (itemId, options) => {
      sendCalls.push({ itemId, by: options.by });
      const lead = { ...APPROVAL_LEAD, email: "test.person@example.invalid" };
      if (status === "sent") {
        await mailer.sendEmail(options.buildEmail(lead, AUTO_URL));
        return { status, lead, sentAt: "2026-12-07T18:00:00.000Z" };
      }
      if (status === "already-sent") {
        return {
          status,
          lead,
          sentAt: "2026-12-06T10:00:00.000Z",
          sentBy: "Auto",
        };
      }
      return { status, lead, stage: "calendly" };
    },
  };
  return {
    sendCalls,
    approval: { tokens, baseUrl: "http://example.test", bookingApproval },
  };
}

async function runJotform({
  services,
  syncOverrides = {},
  status,
  approvalOn = true,
  leadAck = true,
  autoApprove = true,
}) {
  const mailer = fakeMailer();
  const h = autoHarness(mailer, { status });
  await withServer(
    fakePipelineSync(syncOverrides),
    async (base) => {
      const res = await postJotform(
        base,
        jotformForm({ raw: { q6_services: services } }),
      );
      assert.equal(res.status, 200);
      await until(() =>
        mailer.calls.some((m) => /New message/.test(m.subject)),
      );
      await new Promise((resolve) => setTimeout(resolve, 30));
    },
    {
      mailer,
      jotformWebhookSecret: JOTFORM_SECRET,
      leadAckEnabled: leadAck,
      autoApproveEnabled: autoApprove,
      approval: approvalOn ? h.approval : null,
    },
  );
  const michael = mailer.calls.find((m) => /New message/.test(m.subject));
  const client = mailer.calls.filter(
    (m) => m.to === "test.person@example.invalid",
  );
  return { michael, client, sendCalls: h.sendCalls };
}

test("trust-package-only Jotform request gets one email with the booking link", async () => {
  const { michael, client, sendCalls } = await runJotform({
    services: [TRUST],
  });
  assert.equal(sendCalls.length, 1);
  assert.equal(sendCalls[0].by, "Auto");
  assert.equal(client.length, 1);
  assert.ok(client[0].text.includes(AUTO_URL));
  assert.equal(
    client[0].subject,
    "Choose a time for your consultation with Michael Lehr",
  );
  assert.ok(michael.text.includes("sent automatically"));
  assert.ok(!michael.text.includes("/approve/"));
});

test("trust-package-only with auto-approval off waits for Michael like any request", async () => {
  const { michael, client, sendCalls } = await runJotform({
    services: [TRUST],
    autoApprove: false,
  });
  assert.equal(sendCalls.length, 0);
  assert.equal(client.length, 1);
  assert.ok(!client[0].text.includes(AUTO_URL));
  assert.ok(michael.text.includes("http://example.test/approve/1?"));
  assert.ok(!michael.text.includes("sent automatically"));
});

test("trust package plus another service gets the plain ack and an Approve link", async () => {
  const { michael, client, sendCalls } = await runJotform({
    services: [TRUST, "Will Only"],
  });
  assert.equal(sendCalls.length, 0);
  assert.equal(client.length, 1);
  assert.ok(!client[0].text.includes(AUTO_URL));
  assert.ok(michael.text.includes("http://example.test/approve/1?"));
});

test("another single service gets the plain ack and an Approve link", async () => {
  const { michael, client, sendCalls } = await runJotform({
    services: ["Will Only"],
  });
  assert.equal(sendCalls.length, 0);
  assert.equal(client.length, 1);
  assert.ok(michael.text.includes("http://example.test/approve/1?"));
});

test("trust-package-only but flagged-multiple: plain ack, no Approve link, send by hand", async () => {
  const { michael, client, sendCalls } = await runJotform({
    services: [TRUST],
    syncOverrides: { tallyFlagsMultiple: true },
  });
  assert.equal(sendCalls.length, 0);
  assert.equal(client.length, 1);
  assert.ok(!client[0].text.includes(AUTO_URL));
  assert.ok(!michael.text.includes("/approve/"));
  assert.ok(michael.text.includes("send the booking link by hand"));
});

test("trust-package-only but the sync throws: plain ack, no auto-send", async () => {
  const { client, sendCalls } = await runJotform({
    services: [TRUST],
    syncOverrides: { tallyThrows: true },
  });
  assert.equal(sendCalls.length, 0);
  assert.equal(client.length, 1);
  assert.ok(!client[0].text.includes(AUTO_URL));
});

test("trust-package-only and the automatic send fails: plain ack, Approve link plus alert", async () => {
  const { michael, client, sendCalls } = await runJotform({
    services: [TRUST],
    status: "failed",
  });
  assert.equal(sendCalls.length, 1);
  assert.equal(client.length, 1);
  assert.ok(!client[0].text.includes(AUTO_URL));
  assert.ok(michael.text.includes("could not be sent automatically"));
  assert.ok(michael.text.includes("http://example.test/approve/1?"));
});

test("duplicate delivery of a trust-package-only request: no second client email", async () => {
  const { michael, client } = await runJotform({
    services: [TRUST],
    status: "already-sent",
    syncOverrides: { tallyDuplicate: true },
  });
  assert.equal(client.length, 0);
  assert.ok(michael.text.includes("already sent on 2026-12-06T10:00:00.000Z"));
});

test("non-trust Jotform request is never auto-sent", async () => {
  const { sendCalls } = await runJotform({
    services: ["Will Only"],
  });
  assert.equal(sendCalls.length, 0);
});

test("trust-package-only with approval off behaves as before", async () => {
  const { michael, client, sendCalls } = await runJotform({
    services: [TRUST],
    approvalOn: false,
  });
  assert.equal(sendCalls.length, 0);
  assert.equal(client.length, 1);
  assert.ok(!/booking link/i.test(michael.text));
});

test("trust-package-only with the lead acknowledgment disabled is not auto-sent", async () => {
  const { michael, client, sendCalls } = await runJotform({
    services: [TRUST],
    leadAck: false,
  });
  assert.equal(sendCalls.length, 0);
  assert.equal(client.length, 0);
  assert.ok(michael.text.includes("http://example.test/approve/1?"));
});

test("a new request on a reused item that already had a link still gets the plain ack", async () => {
  const { michael, client } = await runJotform({
    services: [TRUST],
    status: "already-sent",
    syncOverrides: { tallyUpdated: true },
  });
  assert.equal(client.length, 1);
  assert.ok(!client[0].text.includes(AUTO_URL));
  assert.ok(
    client[0].text.replace(/\s+/g, " ").includes("reads every request himself"),
  );
  assert.ok(michael.text.includes("already sent on 2026-12-06T10:00:00.000Z"));
});

test("trust-package-only request from an engaged client is not auto-sent (real send-once core)", async () => {
  const { createBookingApproval } = require("./lib/booking-approval");
  const mailer = fakeMailer();
  const links = [];
  const sync = {
    ...fakePipelineSync({ tallyUpdated: true }),
    getLeadForApproval: async (itemId) => ({
      ...APPROVAL_LEAD,
      itemId,
      email: "test.person@example.invalid",
      stage: "Engaged (Accepted)",
    }),
    recordBookingLinkSent: async () => {},
  };
  const approval = {
    tokens: createApprovalTokens({ secret: "test-approval-secret" }),
    baseUrl: "http://example.test",
    bookingApproval: createBookingApproval({
      pipelineSync: sync,
      calendly: { createSingleUseLink: async () => (links.push(1), AUTO_URL) },
      mailer,
      alertTo: "michael@example.com",
    }),
  };
  await withServer(
    sync,
    async (base) => {
      await postJotform(base, jotformForm({ raw: { q6_services: [TRUST] } }));
      await until(() =>
        mailer.calls.some((m) => /New message/.test(m.subject)),
      );
      await new Promise((resolve) => setTimeout(resolve, 30));
    },
    {
      mailer,
      jotformWebhookSecret: JOTFORM_SECRET,
      leadAckEnabled: true,
      autoApproveEnabled: true,
      approval,
    },
  );
  assert.equal(links.length, 0);
  const client = mailer.calls.filter(
    (m) => m.to === "test.person@example.invalid",
  );
  assert.equal(client.length, 1);
  assert.ok(!client[0].text.includes(AUTO_URL));
  const michael = mailer.calls.find((m) => /New message/.test(m.subject));
  assert.ok(michael.text.includes('"Engaged (Accepted)"'));
  assert.ok(!michael.text.includes("/approve/"));
});

test("approve routes refuse an item past New Inquiry with 409 and send nothing", async () => {
  const h = approvalHarness({
    lead: { ...APPROVAL_LEAD, stage: "Declined" },
    result: {
      status: "wrong-stage",
      lead: { ...APPROVAL_LEAD, stage: "Declined" },
    },
  });
  await withServer(
    h.sync,
    async (base) => {
      const get = await fetch(base + approvePath(h.tokens));
      assert.equal(get.status, 409);
      const getBody = await get.text();
      assert.ok(getBody.includes("Declined"));
      assert.ok(!getBody.includes("<form"));

      const post = await fetch(base + approvePath(h.tokens), {
        method: "POST",
      });
      assert.equal(post.status, 409);
      assert.ok((await post.text()).includes("Declined"));
    },
    { approval: h.approval },
  );
});

test("already-sent pages tell Michael to send any new link by hand", async () => {
  const h = approvalHarness({
    lead: {
      ...APPROVAL_LEAD,
      bookingLinkSentAt: "2026-12-06T10:00:00.000Z",
      bookingLinkSentBy: "Auto",
    },
  });
  await withServer(
    h.sync,
    async (base) => {
      const body = await (await fetch(base + approvePath(h.tokens))).text();
      assert.ok(body.includes("send it by hand"));
    },
    { approval: h.approval },
  );
});

// ---------------------------------------------------------------------------
// POST /webhooks/jotform-intake
// ---------------------------------------------------------------------------

const INTAKE_SECRET = "test-intake-webhook-secret";
const INTAKE_FORM = "https://form.jotform.com/263405479823060";

function fakeIntakeReceipt(outcome = "recorded") {
  const calls = [];
  return {
    calls,
    recordIntakeReceived: async (input) => {
      calls.push(input);
      return { outcome };
    },
  };
}

function intakeForm({ formID = "263405479823060", raw = {} } = {}) {
  const form = new FormData();
  form.set("formID", formID);
  form.set("submissionID", "intake-001");
  form.set(
    "rawRequest",
    JSON.stringify({
      q7_lead_id: "42.1800000000.deadbeef",
      q3_emailaddress: "jane@example.com",
      ...raw,
    }),
  );
  return form;
}

function postIntake(base, body, token = INTAKE_SECRET, headers = {}) {
  const query = token === null ? "" : `?token=${encodeURIComponent(token)}`;
  return fetch(`${base}/webhooks/jotform-intake${query}`, {
    method: "POST",
    headers,
    body,
  });
}

function intakeOptions(receipt) {
  return {
    intakeWebhookSecret: INTAKE_SECRET,
    intakeFormUrl: INTAKE_FORM,
    intakeReceipt: receipt,
  };
}

test("the intake webhook is not registered when its secret is unset", async () => {
  await withServer(fakePipelineSync(), async (base) => {
    const res = await postIntake(base, intakeForm(), null);
    assert.equal(res.status, 404);
  });
});

// The startup log reported this flag from the secret alone, so a deploy with
// JOTFORM_INTAKE_WEBHOOK_SECRET set and INTAKE_FORM_URL missing printed
// `intakeWebhook: true` while every Jotform delivery 404'd. The flag now
// reports what the route gate actually did, so the two cannot drift.
test("app.locals.intakeWebhookRegistered is true only when the route exists", async () => {
  const receipt = fakeIntakeReceipt();
  const ready = createApp({
    pipelineSync: fakePipelineSync(),
    mailer: fakeMailer(),
    ...intakeOptions(receipt),
  });
  assert.equal(ready.locals.intakeWebhookRegistered, true);

  for (const [missing, options] of [
    ["intakeFormUrl", { intakeFormUrl: "" }],
    [
      "a form id in intakeFormUrl",
      { intakeFormUrl: "https://example.com/no-digits" },
    ],
    ["intakeWebhookSecret", { intakeWebhookSecret: "" }],
    ["intakeReceipt", { intakeReceipt: null }],
  ]) {
    const app = createApp({
      pipelineSync: fakePipelineSync(),
      mailer: fakeMailer(),
      ...intakeOptions(fakeIntakeReceipt()),
      ...options,
    });
    assert.equal(
      app.locals.intakeWebhookRegistered,
      false,
      `expected the flag to be false with ${missing} absent`,
    );
  }
});

test("the intake webhook is not registered when INTAKE_FORM_URL is unset", async () => {
  const receipt = fakeIntakeReceipt();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await postIntake(base, intakeForm(), INTAKE_SECRET);
      assert.equal(res.status, 404);
      assert.equal(receipt.calls.length, 0);
    },
    { ...intakeOptions(receipt), intakeFormUrl: "" },
  );
});

test("POST /webhooks/jotform-intake rejects a wrong token with 401", async () => {
  const receipt = fakeIntakeReceipt();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await postIntake(base, intakeForm(), "nope");
      assert.equal(res.status, 401);
      assert.equal(receipt.calls.length, 0);
    },
    intakeOptions(receipt),
  );
});

test("POST /webhooks/jotform-intake rejects a non-multipart body with 400", async () => {
  const receipt = fakeIntakeReceipt();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await postIntake(
        base,
        JSON.stringify({ a: 1 }),
        INTAKE_SECRET,
        {
          "content-type": "application/json",
        },
      );
      assert.equal(res.status, 400);
      assert.equal(receipt.calls.length, 0);
    },
    intakeOptions(receipt),
  );
});

test("POST /webhooks/jotform-intake rejects a payload from another form with 400", async () => {
  const receipt = fakeIntakeReceipt();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await postIntake(
        base,
        intakeForm({ formID: "261987912769074" }),
      );
      assert.equal(res.status, 400);
      assert.equal(receipt.calls.length, 0);
    },
    intakeOptions(receipt),
  );
});

test("POST /webhooks/jotform-intake passes the lead token and email to the receipt", async () => {
  const receipt = fakeIntakeReceipt();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await postIntake(base, intakeForm());
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { ok: true, outcome: "recorded" });
      assert.deepEqual(receipt.calls, [
        {
          leadToken: "42.1800000000.deadbeef",
          email: "jane@example.com",
          submissionId: "intake-001",
        },
      ]);
    },
    intakeOptions(receipt),
  );
});

test("an unmatched submission still answers 200 so Jotform stops retrying", async () => {
  const receipt = fakeIntakeReceipt("unmatched");
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await postIntake(base, intakeForm());
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { ok: true, outcome: "unmatched" });
    },
    intakeOptions(receipt),
  );
});

// 14 pages of answers, including Configurable List rows, go well past the
// 100kb that /webhooks/jotform allows. A 413 here would silently discard a
// questionnaire the client spent half an hour on.
test("a questionnaire-sized payload is accepted rather than rejected as too large", async () => {
  const receipt = fakeIntakeReceipt();
  const bulky = {};
  for (let i = 0; i < 200; i += 1) {
    bulky[`q${i + 20}_answer${i}`] = "x".repeat(2000);
  }
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const body = intakeForm({ raw: bulky });
      const res = await postIntake(base, body);
      assert.equal(res.status, 200);
      assert.equal(receipt.calls.length, 1);
      assert.equal(receipt.calls[0].leadToken, "42.1800000000.deadbeef");
    },
    intakeOptions(receipt),
  );
});

// ---------------------------------------------------------------------------
// One-click decline: /decline/:itemId and Decline link in Michael's email
// ---------------------------------------------------------------------------
const { createLeadDecline } = require("./lib/lead-decline");
const { createBookingApproval } = require("./lib/booking-approval");
const { createItemLock } = require("./lib/pipeline-item-lock");

function declineHarness({
  lead = APPROVAL_LEAD,
  emailEnabled = true,
  withApproval = true,
} = {}) {
  const state = { lead: lead ? { ...lead } : null };
  const mailer = fakeMailer();
  const itemLock = createItemLock();
  const sync = {
    ...fakePipelineSync(),
    getLeadForApproval: async () => (state.lead ? { ...state.lead } : null),
    recordBookingLinkSent: async (_id, info) => {
      state.lead.bookingLinkSentAt = info.at;
      state.lead.bookingLinkSentBy = info.by;
      if (state.lead.stage === "New Inquiry") {
        state.lead.stage = "Booking Link Sent";
      }
    },
    recordLeadDeclined: async (_id, info) => {
      state.lead.stage = info.stage;
      state.lead.closedReason = info.closedReason;
      state.lead.stageChangedAt = info.at;
    },
  };
  const declineTokens = createApprovalTokens({
    secret: "test-approval-secret",
    action: "decline",
  });
  const approveTokens = createApprovalTokens({
    secret: "test-approval-secret",
    action: "approve",
  });
  const decline = {
    tokens: declineTokens,
    baseUrl: "http://example.test",
    emailEnabled,
    leadDecline: createLeadDecline({
      pipelineSync: sync,
      mailer,
      alertTo: "michael@example.com",
      emailEnabled,
      itemLock,
    }),
  };
  const approval = withApproval
    ? {
        tokens: approveTokens,
        baseUrl: "http://example.test",
        bookingApproval: createBookingApproval({
          pipelineSync: sync,
          calendly: {
            createSingleUseLink: async () => "https://calendly.com/d/once",
          },
          mailer,
          alertTo: "michael@example.com",
          itemLock,
        }),
      }
    : null;
  return {
    state,
    mailer,
    sync,
    decline,
    approval,
    declineTokens,
    approveTokens,
  };
}

function declinePath(tokens, itemId = "1") {
  const { exp, sig } = tokens.sign(itemId);
  return `/decline/${itemId}?exp=${exp}&sig=${sig}`;
}

test("GET /decline/:id shows confirmation form without mutating or emailing", async () => {
  const h = declineHarness({ emailEnabled: true });
  await withServer(
    h.sync,
    async (base) => {
      const res = await fetch(base + declinePath(h.declineTokens));
      assert.equal(res.status, 200);
      assertPrivateHeaders(res);
      const body = await res.text();
      assert.ok(body.includes("&lt;i&gt;Jane&lt;/i&gt; Doe"));
      assert.ok(!body.includes("jane@example.com"));
      assert.ok(body.includes('<form method="post"'));
      assert.ok(body.includes('name="includeReferral"'));
      assert.equal(h.mailer.calls.length, 0);
      assert.equal(h.state.lead.stage, "New Inquiry");
    },
    { approval: h.approval, decline: h.decline },
  );
});

test("POST /decline/:id emails client when DECLINE_EMAIL_ENABLED=true and closes once", async () => {
  const h = declineHarness({ emailEnabled: true });
  await withServer(
    h.sync,
    async (base) => {
      const path = declinePath(h.declineTokens);
      const res = await fetch(base + path, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "reason=outside-practice-area&includeReferral=1",
      });
      assert.equal(res.status, 200);
      assertPrivateHeaders(res);
      const body = await res.text();
      assert.match(body, /Request closed/);
      assert.equal(h.state.lead.stage, "Not a Fit");
      assert.equal(h.state.lead.closedReason, "Outside practice area");
      assert.equal(h.mailer.calls.length, 1);
      assert.equal(h.mailer.calls[0].to, "jane@example.com");
      assert.ok(h.mailer.calls[0].text.includes("(415) 989-1616"));

      // Second POST is idempotent and does not email again
      const second = await fetch(base + path, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "reason=not-a-fit",
      });
      assert.equal(second.status, 200);
      assert.match(await second.text(), /Already closed/);
      assert.equal(h.mailer.calls.length, 1);
    },
    { approval: h.approval, decline: h.decline },
  );
});

test("POST /decline/:id with emailEnabled=false or reason=silent closes without emailing", async () => {
  for (const cfg of [
    { emailEnabled: false, body: "reason=not-a-fit" },
    { emailEnabled: true, body: "reason=silent" },
  ]) {
    const h = declineHarness({ emailEnabled: cfg.emailEnabled });
    await withServer(
      h.sync,
      async (base) => {
        const res = await fetch(base + declinePath(h.declineTokens), {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: cfg.body,
        });
        assert.equal(res.status, 200);
        assert.match(await res.text(), /without emailing the client/);
        assert.equal(h.mailer.calls.length, 0);
      },
      { approval: h.approval, decline: h.decline },
    );
  }
});

test("POST /decline/:id rejects missing/invalid reason with 400", async () => {
  const h = declineHarness();
  await withServer(
    h.sync,
    async (base) => {
      const res = await fetch(base + declinePath(h.declineTokens), {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "reason=bogus",
      });
      assert.equal(res.status, 400);
      assert.match(await res.text(), /Choose a reason/);
    },
    { approval: h.approval, decline: h.decline },
  );
});

test("cross-action token replay is rejected (approve token on /decline, decline token on /approve)", async () => {
  const h = declineHarness();
  await withServer(
    h.sync,
    async (base) => {
      const approveTok = h.approveTokens.sign("1");
      const declineTok = h.declineTokens.sign("1");

      const r1 = await fetch(
        `${base}/decline/1?exp=${approveTok.exp}&sig=${approveTok.sig}`,
      );
      assert.equal(r1.status, 403);

      const r2 = await fetch(
        `${base}/approve/1?exp=${declineTok.exp}&sig=${declineTok.sig}`,
      );
      assert.equal(r2.status, 403);
    },
    { approval: h.approval, decline: h.decline },
  );
});

test("decline routes reject bad sig (403), expired sig (410), missing item (404), and already-approved item (409)", async () => {
  const h = declineHarness();
  const expiredTokens = createApprovalTokens({
    secret: "test-approval-secret",
    now: () => 0,
    action: "decline",
  });
  await withServer(
    h.sync,
    async (base) => {
      const { exp } = h.declineTokens.sign("1");
      const bad = await fetch(
        `${base}/decline/1?exp=${exp}&sig=${"0".repeat(64)}`,
      );
      assert.equal(bad.status, 403);

      const expired = await fetch(base + declinePath(expiredTokens));
      assert.equal(expired.status, 410);
    },
    { approval: h.approval, decline: h.decline },
  );

  const missingH = declineHarness({ lead: null });
  await withServer(
    missingH.sync,
    async (base) => {
      const res = await fetch(base + declinePath(missingH.declineTokens));
      assert.equal(res.status, 404);
    },
    { approval: missingH.approval, decline: missingH.decline },
  );

  const bookedH = declineHarness({
    lead: {
      ...APPROVAL_LEAD,
      stage: "Consult Scheduled",
      bookingLinkSentAt: "2026-12-06T10:00:00.000Z",
    },
  });
  await withServer(
    bookedH.sync,
    async (base) => {
      const res = await fetch(base + declinePath(bookedH.declineTokens));
      assert.equal(res.status, 409);
      assert.match(await res.text(), /Consultation already booked/);
    },
    { approval: bookedH.approval, decline: bookedH.decline },
  );
});

test("an unused booking link can be declined, with a warning that it still works", async () => {
  const h = declineHarness({
    lead: {
      ...APPROVAL_LEAD,
      stage: "Booking Link Sent",
      bookingLinkSentAt: "2026-12-06T10:00:00.000Z",
      bookingLinkSentBy: "Auto",
    },
  });
  await withServer(
    h.sync,
    async (base) => {
      const page = await fetch(base + declinePath(h.declineTokens));
      assert.equal(page.status, 200);
      assert.match(await page.text(), /still works: Calendly cannot withdraw/);

      const res = await fetch(base + declinePath(h.declineTokens), {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "reason=conflict",
      });
      assert.equal(res.status, 200);
      assert.match(await res.text(), /still works/);
      assert.equal(h.state.lead.stage, "Declined");
      assert.equal(h.mailer.calls.length, 1);
      assert.match(h.mailer.calls[0].text, /disregard the scheduling link/);
    },
    { approval: h.approval, decline: h.decline },
  );
});

test("concurrent POST /approve/:id and POST /decline/:id serialize, and the decline always comes last", async () => {
  const h = declineHarness({ emailEnabled: true });
  await withServer(
    h.sync,
    async (base) => {
      const [aRes, dRes] = await Promise.all([
        fetch(base + approvePath(h.approveTokens), { method: "POST" }),
        fetch(base + declinePath(h.declineTokens), {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: "reason=not-a-fit",
        }),
      ]);
      // The lock serializes the two. Decline first leaves nothing to
      // approve; approve first still allows the decline, whose email then
      // tells the client to disregard the link just sent.
      assert.equal(dRes.status, 200);
      if (aRes.status === 409) {
        assert.equal(h.mailer.calls.length, 1);
      } else {
        assert.equal(aRes.status, 200);
        assert.equal(h.mailer.calls.length, 2);
        assert.match(h.mailer.calls[1].text, /disregard the scheduling link/);
      }
    },
    { approval: h.approval, decline: h.decline },
  );
});

test("new-lead email includes both Approve and Decline links, and an auto-approved request keeps only Decline", async () => {
  const h = declineHarness();
  await withServer(
    h.sync,
    async (base) => {
      await postJotform(base, jotformForm());
      await until(() =>
        h.mailer.calls.some((m) => m.subject.includes("New message")),
      );
      const michael = h.mailer.calls.find((m) =>
        m.subject.includes("New message"),
      );
      assert.ok(michael.text.includes("http://example.test/approve/1?"));
      assert.ok(michael.text.includes("http://example.test/decline/1?"));
      assert.ok(michael.html.includes("Approve and send booking link"));
      assert.ok(michael.html.includes("Decline / Not a fit"));
    },
    {
      mailer: h.mailer,
      approval: h.approval,
      decline: h.decline,
      jotformWebhookSecret: JOTFORM_SECRET,
    },
  );

  // Auto-settled Jotform TRUST_PACKAGE: no Approve, Decline kept
  const autoH = declineHarness();
  const auto = autoHarness(autoH.mailer, { status: "sent" });
  await withServer(
    autoH.sync,
    async (base) => {
      await postJotform(base, jotformForm({ raw: { q6_services: [TRUST] } }));
      await until(() =>
        autoH.mailer.calls.some((m) => m.subject.includes("New message")),
      );
      const michael = autoH.mailer.calls.find((m) =>
        m.subject.includes("New message"),
      );
      assert.ok(!michael.text.includes("/approve/"));
      // Decline stays: a conflict can surface after the automatic send.
      assert.ok(michael.text.includes("/decline/"));
    },
    {
      mailer: autoH.mailer,
      jotformWebhookSecret: JOTFORM_SECRET,
      leadAckEnabled: true,
      autoApproveEnabled: true,
      approval: auto.approval,
      decline: autoH.decline,
    },
  );
});

test("POST /webhooks/jotform-intake alerts Michael when a token-valid payload has the wrong formID", async () => {
  const receipt = fakeIntakeReceipt();
  const mailer = fakeMailer();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await postIntake(base, intakeForm({ formID: "999" }));
      assert.equal(res.status, 400);
      await until(() => mailer.calls.length >= 1);
      assert.ok(mailer.calls[0].subject.includes("unknown intake formID"));
      assert.ok(mailer.calls[0].text.includes("999"));
      assert.equal(receipt.calls.length, 0);
    },
    { ...intakeOptions(receipt), mailer },
  );
});

// --- Clio ---------------------------------------------------------------------

function fakeClio({
  secret = "clio-secret",
  model = "bill",
  echo = false,
  throws = false,
} = {}) {
  const handshakes = [];
  const events = [];
  return {
    handshakes,
    events,
    webhooks: {
      recordHandshake: (id, value) => {
        handshakes.push({ id, value });
        return echo;
      },
      verify: (raw, sig) => {
        const want = crypto
          .createHmac("sha256", secret)
          .update(raw || "")
          .digest("hex");
        return sig === want ? { webhookId: 5, model } : null;
      },
    },
    paymentSync: {
      handleEvent: async (input) => {
        events.push(input);
        if (throws) throw new Error("sharepoint down");
        return { action: "recorded-deposit" };
      },
    },
  };
}

async function waitFor(check, timeoutMs = 2000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 10));
  }
}

test("POST /webhooks/clio answers 410 when the Clio sync is off", async () => {
  await withServer(fakePipelineSync(), async (base) => {
    const res = await fetch(`${base}/webhooks/clio`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(res.status, 410);
  });
});

test("POST /webhooks/clio records a handshake without echoing an unknown secret", async () => {
  const clio = fakeClio();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await fetch(`${base}/webhooks/clio`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Hook-Secret": "hs-1",
        },
        body: JSON.stringify({ data: { webhook_id: 42 } }),
      });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("x-hook-secret"), null);
      assert.deepEqual(clio.handshakes, [{ id: 42, value: "hs-1" }]);
      assert.equal(clio.events.length, 0);
    },
    { clio },
  );
});

test("POST /webhooks/clio echoes a handshake the webhook client recognises", async () => {
  const clio = fakeClio({ echo: true });
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await fetch(`${base}/webhooks/clio`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Hook-Secret": "hs-2",
        },
        body: JSON.stringify({ data: { webhook_id: 43 } }),
      });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("x-hook-secret"), "hs-2");
    },
    { clio },
  );
});

test("POST /webhooks/clio rejects an unsigned or wrongly signed event with 401", async () => {
  const clio = fakeClio();
  const body = JSON.stringify({
    data: { id: 700, state: "paid" },
    meta: { event: "updated", webhook_id: 5 },
  });
  await withServer(
    fakePipelineSync(),
    async (base) => {
      for (const sig of [
        undefined,
        "00",
        crypto.createHmac("sha256", "wrong").update(body).digest("hex"),
      ]) {
        const res = await fetch(`${base}/webhooks/clio`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(sig ? { "X-Hook-Signature": sig } : {}),
          },
          body,
        });
        assert.equal(res.status, 401);
      }
      assert.equal(clio.events.length, 0);
    },
    { clio },
  );
});

test("POST /webhooks/clio acknowledges a signed event and processes it for the signing webhook's model", async () => {
  const clio = fakeClio({ model: "bill" });
  const body = JSON.stringify({
    data: { id: 700, state: "paid" },
    meta: { event: "updated", webhook_id: 5 },
  });
  const sig = crypto
    .createHmac("sha256", "clio-secret")
    .update(body)
    .digest("hex");
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await fetch(`${base}/webhooks/clio`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Hook-Signature": sig,
        },
        body,
      });
      assert.equal(res.status, 200);
      await waitFor(() => clio.events.length === 1);
      assert.deepEqual(clio.events[0], { model: "bill", id: 700 });
    },
    { clio },
  );
});

test("POST /webhooks/clio rejects a signed but malformed event with 400", async () => {
  const clio = fakeClio();
  const body = JSON.stringify({
    data: {},
    meta: { event: "updated", webhook_id: 5 },
  });
  const sig = crypto
    .createHmac("sha256", "clio-secret")
    .update(body)
    .digest("hex");
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await fetch(`${base}/webhooks/clio`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Hook-Signature": sig,
        },
        body,
      });
      assert.equal(res.status, 400);
      assert.equal(clio.events.length, 0);
    },
    { clio },
  );
});

test("POST /webhooks/clio emails an alert when background processing fails", async () => {
  const clio = fakeClio({ model: "matter", throws: true });
  const mailer = fakeMailer();
  const body = JSON.stringify({
    data: { id: 55 },
    meta: { event: "created", webhook_id: 5 },
  });
  const sig = crypto
    .createHmac("sha256", "clio-secret")
    .update(body)
    .digest("hex");
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await fetch(`${base}/webhooks/clio`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Hook-Signature": sig,
        },
        body,
      });
      assert.equal(res.status, 200);
      await waitFor(() => mailer.calls.length === 1);
      assert.match(
        mailer.calls[0].subject,
        /^\[ALERT\] Clio sync failed — matter 55$/,
      );
      assert.match(mailer.calls[0].text, /set ClioMatterID/);
    },
    { clio, mailer },
  );
});

const CLIO_OAUTH = {
  clientId: "cid",
  clientSecret: "csecret",
  redirectUri: "https://hooks.example.com/oauth/clio/callback",
};

test("the Clio authorize pages are absent unless setup mode is on", async () => {
  await withServer(fakePipelineSync(), async (base) => {
    const res = await fetch(`${base}/oauth/clio/start`, { redirect: "manual" });
    assert.equal(res.status, 404);
  });
});

test("GET /oauth/clio/start redirects to Clio with a signed state", async () => {
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await fetch(`${base}/oauth/clio/start`, {
        redirect: "manual",
      });
      assert.equal(res.status, 302);
      assert.equal(res.headers.get("cache-control"), "no-store");
      const to = new URL(res.headers.get("location"));
      assert.equal(
        to.origin + to.pathname,
        "https://app.clio.com/oauth/authorize",
      );
      assert.equal(to.searchParams.get("client_id"), "cid");
      assert.equal(to.searchParams.get("redirect_uri"), CLIO_OAUTH.redirectUri);
      assert.match(
        to.searchParams.get("state"),
        /^\d+\.[0-9a-f]+\.[0-9a-f]{64}$/,
      );
    },
    { clioOAuth: CLIO_OAUTH },
  );
});

test("GET /oauth/clio/callback shows the refresh token once for a valid state", async () => {
  const exchanges = [];
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const start = await fetch(`${base}/oauth/clio/start`, {
        redirect: "manual",
      });
      const state = new URL(start.headers.get("location")).searchParams.get(
        "state",
      );
      const res = await fetch(
        `${base}/oauth/clio/callback?code=c1&state=${encodeURIComponent(state)}`,
      );
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("cache-control"), "no-store");
      const html = await res.text();
      assert.match(html, /CLIO_REFRESH_TOKEN/);
      assert.match(html, /rt-&lt;value&gt;/);
      assert.deepEqual(exchanges, [
        {
          clientId: "cid",
          clientSecret: "csecret",
          code: "c1",
          redirectUri: CLIO_OAUTH.redirectUri,
        },
      ]);
    },
    {
      clioOAuth: CLIO_OAUTH,
      clioExchangeCode: async (input) => {
        exchanges.push(input);
        return { access_token: "at", refresh_token: "rt-<value>" };
      },
    },
  );
});

test("GET /oauth/clio/callback rejects a forged state without calling Clio", async () => {
  let called = false;
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await fetch(
        `${base}/oauth/clio/callback?code=c1&state=9999999999999.ab.cd`,
      );
      assert.equal(res.status, 403);
      assert.equal(called, false);
    },
    {
      clioOAuth: CLIO_OAUTH,
      clioExchangeCode: async () => {
        called = true;
        return {};
      },
    },
  );
});

test("GET /oauth/clio/callback reports a declined grant and a failed exchange", async () => {
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const start = await fetch(`${base}/oauth/clio/start`, {
        redirect: "manual",
      });
      const state = encodeURIComponent(
        new URL(start.headers.get("location")).searchParams.get("state"),
      );
      const declined = await fetch(
        `${base}/oauth/clio/callback?error=access_denied&state=${state}`,
      );
      assert.equal(declined.status, 400);
      const failed = await fetch(
        `${base}/oauth/clio/callback?code=bad&state=${state}`,
      );
      assert.equal(failed.status, 502);
      assert.doesNotMatch(await failed.text(), /bad/);
    },
    {
      clioOAuth: CLIO_OAUTH,
      clioExchangeCode: async () => {
        throw new Error("Clio token request failed (400)");
      },
    },
  );
});

// ---------------------------------------------------------------------------
// /fee-agreement — the Basic Auth form that downloads a fee agreement draft
// ---------------------------------------------------------------------------

const { makeDocx, docxParagraphs } = require("./lib/fixtures/make-docx");

const FEE_LOGIN = { user: "michael", password: "correct-horse-battery" };

function feeAuth(user = FEE_LOGIN.user, pass = FEE_LOGIN.password) {
  return `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}`;
}

function feeFormHarness({ downloadThrows = false, template } = {}) {
  const downloads = [];
  return {
    downloads,
    options: {
      feeAgreementForm: {
        ...FEE_LOGIN,
        templateSingle: "Templates/Single.docx",
        templateJoint: "Templates/Joint.docx",
        driveFiles: {
          downloadByPath: async (path) => {
            downloads.push(path);
            if (downloadThrows) {
              const err = new Error("Graph 404");
              err.status = 404;
              throw err;
            }
            return (
              template ||
              makeDocx([
                "Agreement for {client_names}: {flat_fee}, {product_label}",
              ])
            );
          },
          uploadByPath: async () => {
            throw new Error("the form must not upload");
          },
        },
      },
    },
  };
}

function postFeeForm(base, fields, headers = {}) {
  return fetch(`${base}/fee-agreement`, {
    method: "POST",
    headers: {
      authorization: feeAuth(),
      "content-type": "application/x-www-form-urlencoded",
      ...headers,
    },
    body: new URLSearchParams(fields).toString(),
  });
}

const FEE_FORM = {
  firstName: "Ana",
  lastName: "Diaz",
  email: "ana@example.com",
  product: "TRUST_PACKAGE",
  fee: "950",
};

test("/fee-agreement is not registered without its login settings", async () => {
  const mailer = fakeMailer();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await fetch(`${base}/fee-agreement`, {
        headers: { authorization: feeAuth() },
      });
      assert.equal(res.status, 404);
    },
    { mailer, feeAgreementForm: null },
  );
  const short = createApp({
    pipelineSync: fakePipelineSync(),
    mailer,
    feeAgreementForm: {
      ...feeFormHarness().options.feeAgreementForm,
      password: "short",
    },
  });
  assert.equal(short.locals.feeAgreementPageRegistered, false);
});

test("GET /fee-agreement asks for a login and refuses a wrong one", async () => {
  const h = feeFormHarness();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const none = await fetch(`${base}/fee-agreement`);
      assert.equal(none.status, 401);
      assert.match(none.headers.get("www-authenticate"), /^Basic realm=/);
      assertPrivateHeaders(none);

      const wrong = await fetch(`${base}/fee-agreement`, {
        headers: { authorization: feeAuth(FEE_LOGIN.user, "nope") },
      });
      assert.equal(wrong.status, 401);

      const ok = await fetch(`${base}/fee-agreement`, {
        headers: { authorization: feeAuth() },
      });
      assert.equal(ok.status, 200);
      assertPrivateHeaders(ok);
      const html = await ok.text();
      assert.ok(html.includes('<form method="post" action="/fee-agreement">'));
      assert.ok(html.includes("Complete Living Trust Package"));
    },
    h.options,
  );
});

test("/fee-agreement refuses plain http behind the proxy before asking for the password", async () => {
  const h = feeFormHarness();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await fetch(`${base}/fee-agreement`, {
        headers: { authorization: feeAuth(), "x-forwarded-proto": "http" },
      });
      assert.equal(res.status, 403);
      assert.equal(res.headers.get("www-authenticate"), null);
    },
    h.options,
  );
});

test("POST /fee-agreement downloads the filled single-client draft", async () => {
  const h = feeFormHarness();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await postFeeForm(base, FEE_FORM, {
        "x-forwarded-proto": "https",
      });
      assert.equal(res.status, 200);
      assert.equal(
        res.headers.get("content-type"),
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      );
      assert.match(
        res.headers.get("content-disposition"),
        /^attachment; filename="fee-agreement-draft\.docx"; filename\*=UTF-8''Diaz%2C%20Ana%20-%20Fee%20Agreement%20DRAFT%20\d{4}-\d{2}-\d{2}\.docx$/,
      );
      assertPrivateHeaders(res);
      const out = docxParagraphs(Buffer.from(await res.arrayBuffer()));
      assert.deepEqual(out, [
        "Agreement for Ana Diaz: $950.00, Complete Living Trust Package",
      ]);
      assert.deepEqual(h.downloads, ["Templates/Single.docx"]);
    },
    h.options,
  );
});

test("POST /fee-agreement uses the joint template when a second client is named", async () => {
  const h = feeFormHarness();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await postFeeForm(base, {
        ...FEE_FORM,
        jointFirstName: "Ben",
        jointLastName: "Diaz",
        jointEmail: "ben@example.com",
      });
      assert.equal(res.status, 200);
      const out = docxParagraphs(Buffer.from(await res.arrayBuffer()));
      assert.deepEqual(out, [
        "Agreement for Ana Diaz and Ben Diaz: $950.00, Complete Living Trust Package",
      ]);
      assert.deepEqual(h.downloads, ["Templates/Joint.docx"]);
    },
    h.options,
  );
});

test("POST /fee-agreement shows missing fields in the form's own words", async () => {
  const h = feeFormHarness();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await postFeeForm(base, { ...FEE_FORM, fee: "" });
      assert.equal(res.status, 400);
      const html = await res.text();
      assert.ok(html.includes("Flat fee is missing or not a number."));
      assert.ok(html.includes('value="Ana"'));
      assert.equal(h.downloads.length, 0);
    },
    h.options,
  );
});

test("POST /fee-agreement shows warnings first and downloads once they are acknowledged", async () => {
  const h = feeFormHarness();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const form = { ...FEE_FORM, product: "" };
      const first = await postFeeForm(base, form);
      assert.equal(first.status, 200);
      assert.match(first.headers.get("content-type"), /^text\/html/);
      const html = await first.text();
      assert.ok(html.includes("check the scope section by hand"));
      assert.ok(html.includes('name="acknowledged" value="1"'));
      assert.equal(h.downloads.length, 0);

      const second = await postFeeForm(base, { ...form, acknowledged: "1" });
      assert.equal(second.status, 200);
      assert.match(second.headers.get("content-disposition"), /^attachment/);
    },
    h.options,
  );
});

test("POST /fee-agreement refuses a form posted from another site", async () => {
  const h = feeFormHarness();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const fromOrigin = await postFeeForm(base, FEE_FORM, {
        origin: "https://evil.example",
      });
      assert.equal(fromOrigin.status, 403);
      const fromFetchSite = await postFeeForm(base, FEE_FORM, {
        "sec-fetch-site": "cross-site",
      });
      assert.equal(fromFetchSite.status, 403);
      assert.equal(h.downloads.length, 0);

      const sameOrigin = await postFeeForm(base, FEE_FORM, {
        origin: base,
        "sec-fetch-site": "same-origin",
      });
      assert.equal(sameOrigin.status, 200);
    },
    h.options,
  );
});

test("POST /fee-agreement needs the login too", async () => {
  const h = feeFormHarness();
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await postFeeForm(base, FEE_FORM, {
        authorization: feeAuth(FEE_LOGIN.user, "nope"),
      });
      assert.equal(res.status, 401);
      assert.equal(h.downloads.length, 0);
    },
    h.options,
  );
});

test("POST /fee-agreement explains a template or SharePoint failure on the form", async () => {
  const broken = feeFormHarness({
    template: makeDocx(["Hourly: {hourly_rate}"]),
  });
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await postFeeForm(base, FEE_FORM);
      assert.equal(res.status, 422);
      assert.ok((await res.text()).includes("hourly_rate"));
    },
    broken.options,
  );

  const missing = feeFormHarness({ downloadThrows: true });
  await withServer(
    fakePipelineSync(),
    async (base) => {
      const res = await postFeeForm(base, FEE_FORM);
      assert.equal(res.status, 502);
      assert.ok(
        (await res.text()).includes("could not be loaded from SharePoint"),
      );
    },
    missing.options,
  );
});
