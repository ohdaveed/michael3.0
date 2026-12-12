"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  parseTallyWebhook,
  parseCalendlyWebhook,
  parseGraphNotification,
  parseChatLead,
  parseJotformWebhook,
  parseClioEvent,
  parseClioHandshake,
} = require("./schemas");

// --- Tally ------------------------------------------------------------------

test("accepts a Tally submission with text and choice fields", () => {
  const result = parseTallyWebhook({
    eventId: "evt_1",
    data: {
      submissionId: "sub_1",
      formId: "ob17lb",
      fields: [
        { label: "Email", type: "INPUT_EMAIL", value: "jane@example.com" },
        {
          label: "Service needed",
          type: "DROPDOWN",
          value: ["opt_a"],
          options: [{ id: "opt_a", text: "Will Only" }],
        },
      ],
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.data.data.formId, "ob17lb");
  assert.equal(result.data.data.fields.length, 2);
});

test("rejects a Tally payload with no formId", () => {
  const result = parseTallyWebhook({ data: { fields: [] } });
  assert.equal(result.ok, false);
  assert.match(result.error, /formId/);
});

test("rejects a Tally payload with no data object", () => {
  assert.equal(parseTallyWebhook({}).ok, false);
  assert.equal(parseTallyWebhook(null).ok, false);
  assert.equal(parseTallyWebhook("not an object").ok, false);
});

test("defaults missing Tally fields to an empty array", () => {
  const result = parseTallyWebhook({ data: { formId: "ob17lb" } });
  assert.equal(result.ok, true);
  assert.deepEqual(result.data.data.fields, []);
});

test("accepts a null field value, which Tally sends for a blank input", () => {
  const result = parseTallyWebhook({
    data: { formId: "ob17lb", fields: [{ label: "Phone", value: null }] },
  });
  assert.equal(result.ok, true);
});

test("keeps unrecognised Tally keys from failing the parse", () => {
  const result = parseTallyWebhook({
    data: { formId: "ob17lb", fields: [], somethingNew: true },
    futureTopLevelKey: 1,
  });
  assert.equal(result.ok, true);
});

// --- Calendly ---------------------------------------------------------------

test("accepts an invitee.created payload", () => {
  const result = parseCalendlyWebhook({
    event: "invitee.created",
    payload: {
      uri: "https://api.calendly.com/scheduled_events/abc/invitees/def",
      invitee: { name: "Jane Doe", email: "jane@example.com" },
      event: { name: "Consultation", start_time: "2026-09-01T17:00:00Z" },
      questions_and_answers: [{ question: "Topic?", answer: "Trust" }],
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.data.event, "invitee.created");
});

test("rejects a Calendly payload with no event type", () => {
  const result = parseCalendlyWebhook({ payload: {} });
  assert.equal(result.ok, false);
  assert.match(result.error, /event/);
});

test("defaults a missing Calendly payload to an empty object", () => {
  const result = parseCalendlyWebhook({ event: "invitee.canceled" });
  assert.equal(result.ok, true);
  assert.deepEqual(result.data.payload, {});
});

test("accepts null first_name/last_name, which Calendly sends when unset", () => {
  const result = parseCalendlyWebhook({
    event: "invitee.created",
    payload: { invitee: { first_name: null, last_name: null } },
  });
  assert.equal(result.ok, true);
});

// --- Graph ------------------------------------------------------------------

test("accepts a Graph notification batch", () => {
  const result = parseGraphNotification({
    value: [
      {
        clientState: "secret",
        resourceData: { id: "17" },
        changeType: "updated",
      },
      { clientState: "secret", resourceData: { id: "18" } },
    ],
  });
  assert.equal(result.ok, true);
  assert.equal(result.data.value.length, 2);
});

test("defaults a missing Graph value array to empty", () => {
  const result = parseGraphNotification({});
  assert.equal(result.ok, true);
  assert.deepEqual(result.data.value, []);
});

test("rejects a Graph value that is not an array", () => {
  const result = parseGraphNotification({ value: "nope" });
  assert.equal(result.ok, false);
});

// --- Non-stripping behaviour ------------------------------------------------
// These guard the `.loose()` decision in schemas.js. A bare `z.object()` would
// pass every assertion above and still delete these fields on the way through,
// which is exactly how they were lost the first time.

test("preserves event.end_time, which the handler writes to ConsultEnd", () => {
  const result = parseCalendlyWebhook({
    event: "invitee.created",
    payload: {
      event: {
        name: "Consultation",
        start_time: "2026-09-01T17:00:00Z",
        end_time: "2026-09-01T17:30:00Z",
      },
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.data.payload.event.end_time, "2026-09-01T17:30:00Z");
});

test("preserves invitee.cancellation, which the handler reads for the reason", () => {
  const result = parseCalendlyWebhook({
    event: "invitee.canceled",
    payload: {
      invitee: {
        email: "jane@example.com",
        cancellation: { reason: "Rescheduling", canceled_by: "Jane Doe" },
      },
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.data.payload.invitee.cancellation.reason, "Rescheduling");
});

test("preserves unrecognised keys rather than deleting them", () => {
  const result = parseCalendlyWebhook({
    event: "invitee.created",
    payload: { uri: "https://x", some_future_calendly_field: "kept" },
  });
  assert.equal(result.ok, true);
  assert.equal(result.data.payload.some_future_calendly_field, "kept");
});

test("preserves unrecognised Tally field keys", () => {
  const result = parseTallyWebhook({
    data: {
      formId: "ob17lb",
      fields: [{ label: "Email", value: "a@b.c", newTallyProperty: "kept" }],
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.data.data.fields[0].newTallyProperty, "kept");
});

// --- Chat lead --------------------------------------------------------------

test("parseChatLead accepts email-only or phone-only lead and defaults serviceCode to NOT_SURE_OTHER", () => {
  const phoneOnly = parseChatLead({
    firstName: " Jane ",
    lastName: " Doe ",
    email: "",
    phone: " (415) 555-0100 ",
    message: " Please call me back. ",
    extraField: "preserved",
  });
  assert.equal(phoneOnly.ok, true);
  assert.equal(phoneOnly.data.firstName, "Jane");
  assert.equal(phoneOnly.data.lastName, "Doe");
  assert.equal(phoneOnly.data.email, "");
  assert.equal(phoneOnly.data.phone, "(415) 555-0100");
  assert.equal(phoneOnly.data.message, "Please call me back.");
  assert.equal(phoneOnly.data.serviceCode, "NOT_SURE_OTHER");
  assert.equal(phoneOnly.data.topic, "");
  assert.equal(phoneOnly.data.referringUrl, "");
  assert.equal(phoneOnly.data.website, "");
  assert.equal(phoneOnly.data.extraField, "preserved");

  const emailOnly = parseChatLead({
    firstName: "Jane",
    lastName: "Doe",
    email: "jane@example.com",
    phone: "",
    serviceCode: "TRUST_PACKAGE",
    topic: "fees",
    referringUrl: "https://www.lehr-law.com/services.html",
    submissionId: "chat-1",
    message: "Question about living trusts.",
  });
  assert.equal(emailOnly.ok, true);
  assert.equal(emailOnly.data.email, "jane@example.com");
  assert.equal(emailOnly.data.phone, "");
  assert.equal(emailOnly.data.serviceCode, "TRUST_PACKAGE");
  assert.equal(emailOnly.data.topic, "fees");
  assert.equal(emailOnly.data.submissionId, "chat-1");

  const omittedOptionalContact = parseChatLead({
    firstName: "Jane",
    lastName: "Doe",
    phone: "4155550100",
    message: "Callback please.",
  });
  assert.equal(omittedOptionalContact.ok, true);
  assert.equal(omittedOptionalContact.data.email, "");
});

test("parseChatLead rejects missing contact info, short phone, invalid serviceCode, or missing name", () => {
  assert.equal(
    parseChatLead({
      firstName: "Jane",
      lastName: "Doe",
      email: "",
      phone: "123",
      message: "Hi",
    }).ok,
    false,
  );

  assert.equal(
    parseChatLead({
      firstName: "Jane",
      lastName: "Doe",
      email: "",
      phone: "",
      message: "Hi",
    }).ok,
    false,
  );

  assert.equal(
    parseChatLead({
      firstName: "Jane",
      lastName: "Doe",
      email: "jane@example.com",
      phone: "",
      serviceCode: "BOGUS",
      message: "Hi",
    }).ok,
    false,
  );

  assert.equal(
    parseChatLead({
      firstName: "Jane",
      lastName: "Doe",
      email: "not-an-email",
      phone: "(415) 555-0100",
      message: "Hi",
    }).ok,
    false,
  );

  assert.equal(
    parseChatLead({
      firstName: "   ",
      lastName: "Doe",
      email: "jane@example.com",
      phone: "",
      message: "Hi",
    }).ok,
    false,
  );

  assert.equal(
    parseChatLead({
      firstName: "Jane",
      lastName: "Doe",
      email: "jane@example.com",
      phone: "",
      message: "   ",
    }).ok,
    false,
  );

  assert.equal(parseChatLead(null).ok, false);
});

// --- Jotform ----------------------------------------------------------------

test("parseJotformWebhook accepts formID, submissionID and a JSON rawRequest", () => {
  const result = parseJotformWebhook({
    formID: "1",
    submissionID: "2",
    rawRequest: JSON.stringify({ q3_email: "a@b.co" }),
  });
  assert.equal(result.ok, true);
  assert.equal(result.data.rawRequest.q3_email, "a@b.co");
});

test("parseJotformWebhook rejects a rawRequest that is not JSON", () => {
  const result = parseJotformWebhook({
    formID: "1",
    submissionID: "2",
    rawRequest: "{oops",
  });
  assert.equal(result.ok, false);
});

test("parseJotformWebhook rejects a missing submissionID", () => {
  const result = parseJotformWebhook({
    formID: "1",
    rawRequest: "{}",
  });
  assert.equal(result.ok, false);
});

test("parseJotformWebhook keeps unknown top-level keys", () => {
  const result = parseJotformWebhook({
    formID: "1",
    submissionID: "2",
    rawRequest: "{}",
    pretty: "Email:a@b.co",
  });
  assert.equal(result.ok, true);
  assert.equal(result.data.pretty, "Email:a@b.co");
});

// --- Clio -------------------------------------------------------------------

test("accepts a Clio event and keeps the extra fields", () => {
  const result = parseClioEvent({
    data: { id: 152, etag: '"abc"', state: "paid" },
    meta: { event: "updated", webhook_id: 1234 },
  });
  assert.equal(result.ok, true);
  assert.equal(result.data.data.id, 152);
  assert.equal(result.data.data.state, "paid");
  assert.equal(result.data.meta.webhook_id, 1234);
});

test("rejects a Clio event with no record id", () => {
  const result = parseClioEvent({
    data: {},
    meta: { event: "created", webhook_id: 1 },
  });
  assert.equal(result.ok, false);
});

test("rejects a Clio event with a non-numeric id", () => {
  const result = parseClioEvent({
    data: { id: "../matters" },
    meta: { event: "created", webhook_id: 1 },
  });
  assert.equal(result.ok, false);
});

test("accepts a Clio handshake body", () => {
  const result = parseClioHandshake({ data: { webhook_id: "77" } });
  assert.equal(result.ok, true);
  assert.equal(result.data.data.webhook_id, 77);
});

test("rejects a Clio handshake with no webhook id", () => {
  assert.equal(parseClioHandshake({ data: {} }).ok, false);
});
