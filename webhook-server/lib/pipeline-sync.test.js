"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createPipelineSync } = require("./pipeline-sync");

function fakeSharepointClient(overrides = {}) {
  const calls = { create: [], update: [] };
  return {
    calls,
    findOpenItemByEmail: overrides.findOpenItemByEmail || (async () => []),
    findItemByCalendlyEventUri:
      overrides.findItemByCalendlyEventUri || (async () => null),
    getPipelineItem: overrides.getPipelineItem || (async () => null),
    createPipelineItem: async (fields) => {
      calls.create.push(fields);
      return { id: "new-1" };
    },
    updatePipelineItem: async (itemId, fields) => {
      calls.update.push({ itemId, fields });
      return null;
    },
  };
}

const TALLY_INPUT = {
  submissionId: "sub-1",
  firstName: "Jane",
  lastName: "Doe",
  email: "jane@example.com",
  phone: "415-555-0100",
  service: "Will Only",
};

test("syncTallyMessage creates a new row when no open item matches", async () => {
  const sp = fakeSharepointClient();
  const sync = createPipelineSync({ sharepointClient: sp });

  const result = await sync.syncTallyMessage(TALLY_INPUT);

  assert.equal(result.action, "created");
  assert.equal(sp.calls.create[0].DesiredProductCode, "WILL_ONLY");
  assert.equal(sp.calls.create[0].Stage, "New Inquiry");
  assert.equal(sp.calls.create[0].Source, "Website Message");
});

test("syncTallyMessage updates the single existing open item without touching Stage", async () => {
  const sp = fakeSharepointClient({
    findOpenItemByEmail: async () => [
      {
        id: "1",
        fields: {
          TallySubmissionID: "old-sub",
          InquiryReceivedAt: "2026-01-01T00:00:00Z",
        },
      },
    ],
  });
  const sync = createPipelineSync({ sharepointClient: sp });

  const result = await sync.syncTallyMessage(TALLY_INPUT);

  assert.equal(result.action, "updated");
  assert.equal(sp.calls.update[0].itemId, "1");
  assert.equal("Stage" in sp.calls.update[0].fields, false);
});

test("syncTallyMessage is a no-op on re-delivery of the same submissionId", async () => {
  const sp = fakeSharepointClient({
    findOpenItemByEmail: async () => [
      {
        id: "1",
        fields: {
          TallySubmissionID: "sub-1",
          InquiryReceivedAt: "2026-01-01T00:00:00Z",
        },
      },
    ],
  });
  const sync = createPipelineSync({ sharepointClient: sp });

  const result = await sync.syncTallyMessage(TALLY_INPUT);

  assert.equal(result.action, "no-op-duplicate");
  assert.equal(sp.calls.update.length, 0);
  assert.equal(sp.calls.create.length, 0);
});

test("syncTallyMessage flags multiple open matches on the newest row instead of guessing", async () => {
  const sp = fakeSharepointClient({
    findOpenItemByEmail: async () => [
      {
        id: "1",
        fields: { InquiryReceivedAt: "2026-01-01T00:00:00Z", Notes: "" },
      },
      {
        id: "2",
        fields: { InquiryReceivedAt: "2026-02-01T00:00:00Z", Notes: "" },
      },
    ],
  });
  const sync = createPipelineSync({ sharepointClient: sp });

  const result = await sync.syncTallyMessage(TALLY_INPUT);

  assert.equal(result.action, "flagged-multiple");
  assert.equal(sp.calls.update[0].itemId, "2");
  assert.match(sp.calls.update[0].fields.Notes, /NEEDS REVIEW/);
  assert.equal(sp.calls.create.length, 0);
});

const CALENDLY_BOOKING_INPUT = {
  eventUri: "https://api.calendly.com/scheduled_events/abc/invitees/def",
  name: "Jane Doe",
  email: "jane@example.com",
  startTime: "2026-08-01T18:00:00.000Z",
  endTime: "2026-08-01T18:30:00.000Z",
  timeZone: "America/Los_Angeles",
  cancelUrl: "https://calendly.com/cancellations/def",
  rescheduleUrl: "https://calendly.com/reschedulings/def",
};

test("syncCalendlyBooking creates a new row with Stage Consult Scheduled", async () => {
  const sp = fakeSharepointClient();
  const sync = createPipelineSync({ sharepointClient: sp });

  const result = await sync.syncCalendlyBooking(CALENDLY_BOOKING_INPUT);

  assert.equal(result.action, "created");
  assert.equal(sp.calls.create[0].Stage, "Consult Scheduled");
  assert.equal(
    sp.calls.create[0].CalendlyEventURI,
    CALENDLY_BOOKING_INPUT.eventUri,
  );
  assert.equal(sp.calls.create[0].FirstName, "Jane");
  assert.equal(sp.calls.create[0].LastName, "Doe");
});

test("syncCalendlyBooking is a no-op on re-delivery of the same eventUri", async () => {
  const sp = fakeSharepointClient({
    findOpenItemByEmail: async () => [
      {
        id: "1",
        fields: {
          CalendlyEventURI: CALENDLY_BOOKING_INPUT.eventUri,
          InquiryReceivedAt: "2026-01-01T00:00:00Z",
        },
      },
    ],
  });
  const sync = createPipelineSync({ sharepointClient: sp });

  const result = await sync.syncCalendlyBooking(CALENDLY_BOOKING_INPUT);

  assert.equal(result.action, "no-op-duplicate");
  assert.equal(sp.calls.update.length, 0);
});

test("syncCalendlyBooking reports the row's previous start when it moves a booking", async () => {
  const sp = fakeSharepointClient({
    findOpenItemByEmail: async () => [
      {
        id: "4",
        fields: {
          CalendlyEventURI:
            "https://api.calendly.com/scheduled_events/old/invitees/old",
          ConsultStart: "2026-07-30T17:00:00.000Z",
        },
      },
    ],
  });
  const sync = createPipelineSync({ sharepointClient: sp });

  const result = await sync.syncCalendlyBooking(CALENDLY_BOOKING_INPUT);

  assert.equal(result.action, "updated");
  assert.equal(result.previousStart, "2026-07-30T17:00:00.000Z");
  assert.equal(
    sp.calls.update[0].fields.ConsultStart,
    CALENDLY_BOOKING_INPUT.startTime,
  );
  assert.equal(sp.calls.update[0].fields.Stage, "Consult Scheduled");
});

// Audit #242: a booking under another email used to create a second row
// (LastName "(unknown)") and leave the lead's row at Booking Link Sent.
test("syncCalendlyBooking updates the tagged row even when the booking email differs", async () => {
  const sp = fakeSharepointClient({
    getPipelineItem: async (id) =>
      id === "12"
        ? {
            id: "12",
            fields: {
              Stage: "Booking Link Sent",
              Email: "jane@work.example",
              Notes: "Request via Jotform",
            },
          }
        : null,
  });
  const sync = createPipelineSync({ sharepointClient: sp });

  const result = await sync.syncCalendlyBooking({
    ...CALENDLY_BOOKING_INPUT,
    email: "jane.personal@example.com",
    itemId: "12",
  });

  assert.equal(result.action, "updated");
  assert.equal(result.itemId, "12");
  assert.equal(result.matchedBy, "booking-link");
  assert.equal(sp.calls.create.length, 0);
  assert.equal(sp.calls.update.length, 1);
  const { itemId, fields } = sp.calls.update[0];
  assert.equal(itemId, "12");
  assert.equal(fields.Stage, "Consult Scheduled");
  assert.equal(fields.CalendlyEventURI, CALENDLY_BOOKING_INPUT.eventUri);
  assert.equal(fields.Email, undefined, "the row keeps its own email");
  assert.match(fields.Notes, /^Request via Jotform\n/);
  assert.match(
    fields.Notes,
    /Booked in Calendly as jane\.personal@example\.com/,
  );
});

test("syncCalendlyBooking adds no note when the tagged row has the same email", async () => {
  const sp = fakeSharepointClient({
    getPipelineItem: async () => ({
      id: "12",
      fields: { Stage: "Booking Link Sent", Email: "JANE@example.com" },
    }),
  });
  const sync = createPipelineSync({ sharepointClient: sp });
  await sync.syncCalendlyBooking({ ...CALENDLY_BOOKING_INPUT, itemId: "12" });
  assert.doesNotMatch(sp.calls.update[0].fields.Notes, /Booked in Calendly as/);
});

test("syncCalendlyBooking falls back to email when the tagged row is closed or gone", async () => {
  for (const tagged of [
    { id: "12", fields: { Stage: "No Response", Email: "jane@example.com" } },
    null,
  ]) {
    const sp = fakeSharepointClient({
      getPipelineItem: async () => tagged,
    });
    const sync = createPipelineSync({ sharepointClient: sp });
    const result = await sync.syncCalendlyBooking({
      ...CALENDLY_BOOKING_INPUT,
      itemId: "12",
    });
    assert.equal(result.action, "created");
    assert.equal(sp.calls.update.length, 0);
  }
});

test("syncCalendlyBooking reports a booking on a declined tagged row and writes nothing", async () => {
  for (const stage of ["Declined", "Not a Fit"]) {
    const sp = fakeSharepointClient({
      getPipelineItem: async () => ({
        id: "12",
        fields: { Stage: stage, ClosedReason: "Conflict" },
      }),
    });
    const sync = createPipelineSync({ sharepointClient: sp });
    const result = await sync.syncCalendlyBooking({
      ...CALENDLY_BOOKING_INPUT,
      itemId: "12",
    });
    assert.equal(result.action, "declined-booked");
    assert.equal(result.stage, stage);
    assert.equal(result.closedReason, "Conflict");
    assert.equal(sp.calls.update.length, 0);
    assert.equal(sp.calls.create.length, 0);
  }
});

test("syncCalendlyBooking is a no-op on re-delivery to the tagged row", async () => {
  const sp = fakeSharepointClient({
    getPipelineItem: async () => ({
      id: "12",
      fields: {
        Stage: "Consult Scheduled",
        CalendlyEventURI: CALENDLY_BOOKING_INPUT.eventUri,
      },
    }),
  });
  const sync = createPipelineSync({ sharepointClient: sp });
  const result = await sync.syncCalendlyBooking({
    ...CALENDLY_BOOKING_INPUT,
    itemId: "12",
  });
  assert.equal(result.action, "no-op-duplicate");
  assert.equal(sp.calls.update.length, 0);
});

test("syncCalendlyCancellation matches by CalendlyEventURI, not email", async () => {
  const sp = fakeSharepointClient({
    findItemByCalendlyEventUri: async (uri) =>
      uri === "https://api.calendly.com/x" ? { id: "1", fields: {} } : null,
  });
  const sync = createPipelineSync({ sharepointClient: sp });

  const result = await sync.syncCalendlyCancellation({
    eventUri: "https://api.calendly.com/x",
  });

  assert.equal(result.action, "cancelled");
  assert.equal(sp.calls.update[0].fields.Stage, "Consult Cancelled");
});

test("syncCalendlyCancellation is a safe no-op when no item matches", async () => {
  const sp = fakeSharepointClient();
  const sync = createPipelineSync({ sharepointClient: sp });

  const result = await sync.syncCalendlyCancellation({
    eventUri: "https://api.calendly.com/unknown",
  });

  assert.equal(result.action, "no-matching-item");
  assert.equal(sp.calls.update.length, 0);
});

test("a Graph failure rejects the promise instead of silently succeeding", async () => {
  const sp = fakeSharepointClient();
  sp.findOpenItemByEmail = async () => {
    throw new Error("[graph] GET /sites/x/lists/y/items failed: 403 Forbidden");
  };
  const sync = createPipelineSync({ sharepointClient: sp });

  await assert.rejects(() => sync.syncTallyMessage(TALLY_INPUT), /403/);
});

test("syncTallyMessage skips blank email and preserves existing Phone when omitted", async () => {
  let lookedUp = false;
  const spBlank = fakeSharepointClient({
    findOpenItemByEmail: async () => {
      lookedUp = true;
      return [];
    },
  });
  const skipped = await createPipelineSync({
    sharepointClient: spBlank,
  }).syncTallyMessage({ ...TALLY_INPUT, email: "  " });
  assert.deepEqual(skipped, { ok: true, action: "skipped-no-email" });
  assert.equal(lookedUp, false);

  const spUpdate = fakeSharepointClient({
    findOpenItemByEmail: async () => [
      {
        id: "5",
        fields: {
          TallySubmissionID: "old-sub",
          Phone: "415-555-9999",
          InquiryReceivedAt: "2026-01-01T00:00:00Z",
        },
      },
    ],
  });
  await createPipelineSync({ sharepointClient: spUpdate }).syncTallyMessage({
    ...TALLY_INPUT,
    phone: "(not provided)",
  });
  assert.equal("Phone" in spUpdate.calls.update[0].fields, false);
});

test("syncCalendlyBooking appends booking notes to existing Notes and guards blank email/eventUri", async () => {
  const sp = fakeSharepointClient({
    findOpenItemByEmail: async () => [
      {
        id: "8",
        fields: {
          Notes: "[Website Assistant: fees] [chat:chat-1]",
          InquiryReceivedAt: "2026-01-01T00:00:00Z",
        },
      },
    ],
  });
  const sync = createPipelineSync({ sharepointClient: sp });
  await sync.syncCalendlyBooking(CALENDLY_BOOKING_INPUT);
  const notes = sp.calls.update[0].fields.Notes;
  assert.ok(notes.includes("[Website Assistant: fees] [chat:chat-1]"));
  assert.ok(notes.includes("Reschedule:"));
  assert.ok(notes.includes("Cancel:"));

  let lookedUpCancel = false;
  const spCancel = fakeSharepointClient({
    findItemByCalendlyEventUri: async () => {
      lookedUpCancel = true;
      return null;
    },
  });
  const cancelRes = await createPipelineSync({
    sharepointClient: spCancel,
  }).syncCalendlyCancellation({ eventUri: "" });
  assert.deepEqual(cancelRes, { ok: true, action: "no-matching-item" });
  assert.equal(lookedUpCancel, false);
});

// --- Chat lead --------------------------------------------------------------

test("syncChatLead skips SharePoint when email is blank", async () => {
  let lookedUp = false;
  const sp = fakeSharepointClient({
    findOpenItemByEmail: async () => {
      lookedUp = true;
      return [];
    },
  });
  const sync = createPipelineSync({ sharepointClient: sp });

  const result = await sync.syncChatLead({
    submissionId: "chat-0",
    firstName: "Jane",
    lastName: "Doe",
    email: "",
    phone: "(415) 555-0100",
    service: "Complete Living Trust Package",
    topic: "fees",
  });

  assert.deepEqual(result, { ok: true, action: "skipped-no-email" });
  assert.equal(lookedUp, false);
  assert.equal(sp.calls.create.length, 0);
  assert.equal(sp.calls.update.length, 0);
});

test("syncChatLead creates a Website Message row tagged with [Website Assistant] and [chat:id]", async () => {
  const sp = fakeSharepointClient();
  const sync = createPipelineSync({ sharepointClient: sp });

  const result = await sync.syncChatLead({
    submissionId: "chat-1",
    firstName: "Jane",
    lastName: "Doe",
    email: "jane@example.com",
    phone: "(415) 555-0100",
    service: "Complete Living Trust Package",
    topic: "fees",
  });

  assert.deepEqual(result, { ok: true, action: "created", itemId: "new-1" });
  assert.equal(sp.calls.create.length, 1);
  const created = sp.calls.create[0];
  assert.equal(created.Source, "Website Message");
  assert.equal(created.Stage, "New Inquiry");
  assert.equal(created.DesiredProductLabel, "Complete Living Trust Package");
  assert.equal(created.DesiredProductCode, "TRUST_PACKAGE");
  assert.equal(created.FirstName, "Jane");
  assert.equal(created.LastName, "Doe");
  assert.equal(created.Email, "jane@example.com");
  assert.equal(created.Phone, "(415) 555-0100");
  assert.ok(created.InquiryReceivedAt);
  assert.equal(created.Notes.includes("[Website Assistant: fees]"), true);
  assert.equal(created.Notes.includes("[chat:chat-1]"), true);
  assert.equal("TallySubmissionID" in created, false);
});

test("syncChatLead deduplicates repeated submissionId in Notes without touching TallySubmissionID", async () => {
  const spForUpdate = fakeSharepointClient({
    findOpenItemByEmail: async () => [
      {
        id: "7",
        fields: {
          TallySubmissionID: "tally-9",
          Notes: "Initial contact form note",
          InquiryReceivedAt: "2026-01-01T00:00:00Z",
        },
      },
    ],
  });
  const syncUpdate = createPipelineSync({ sharepointClient: spForUpdate });

  const updated = await syncUpdate.syncChatLead({
    submissionId: "chat-2",
    firstName: "Jane",
    lastName: "Doe",
    email: "jane@example.com",
    phone: "",
    service: "Will Only",
    topic: "",
  });

  assert.deepEqual(updated, { ok: true, action: "updated", itemId: "7" });
  assert.equal(spForUpdate.calls.update.length, 1);
  const updateFields = spForUpdate.calls.update[0].fields;
  assert.equal("TallySubmissionID" in updateFields, false);
  assert.equal("Stage" in updateFields, false);
  assert.equal("Phone" in updateFields, false);
  assert.equal(updateFields.DesiredProductLabel, "Will Only");
  assert.equal(updateFields.DesiredProductCode, "WILL_ONLY");
  assert.equal(updateFields.Notes.includes("Initial contact form note"), true);
  assert.equal(updateFields.Notes.includes("[Website Assistant]"), true);
  assert.equal(updateFields.Notes.includes("[chat:chat-2]"), true);

  const spForDup = fakeSharepointClient({
    findOpenItemByEmail: async () => [
      {
        id: "7",
        fields: {
          TallySubmissionID: "tally-9",
          Notes: "Initial contact form note\n[Website Assistant] [chat:chat-2]",
          InquiryReceivedAt: "2026-01-01T00:00:00Z",
        },
      },
    ],
  });
  const syncDup = createPipelineSync({ sharepointClient: spForDup });

  const dupResult = await syncDup.syncChatLead({
    submissionId: "chat-2",
    firstName: "Jane",
    lastName: "Doe",
    email: "jane@example.com",
    phone: "415-555-0100",
    service: "Will Only",
    topic: "",
  });

  assert.deepEqual(dupResult, {
    ok: true,
    action: "no-op-duplicate",
    itemId: "7",
  });
  assert.equal(spForDup.calls.update.length, 0);
  assert.equal(spForDup.calls.create.length, 0);
});

test("syncChatLead flags multiple open matches on the newest row", async () => {
  const sp = fakeSharepointClient({
    findOpenItemByEmail: async () => [
      {
        id: "1",
        fields: { InquiryReceivedAt: "2026-01-01T00:00:00Z", Notes: "" },
      },
      {
        id: "2",
        fields: { InquiryReceivedAt: "2026-02-01T00:00:00Z", Notes: "" },
      },
    ],
  });
  const sync = createPipelineSync({ sharepointClient: sp });

  const result = await sync.syncChatLead({
    submissionId: "chat-3",
    firstName: "Jane",
    lastName: "Doe",
    email: "jane@example.com",
    phone: "",
    service: "Will Only",
    topic: "",
  });

  assert.deepEqual(result, {
    ok: true,
    action: "flagged-multiple",
    itemId: "2",
  });
  assert.equal(sp.calls.update[0].itemId, "2");
  assert.match(sp.calls.update[0].fields.Notes, /NEEDS REVIEW/);
  assert.equal(sp.calls.create.length, 0);
});

test("syncChatLead updates Phone when provided on an existing item and formats topic tag", async () => {
  const sp = fakeSharepointClient({
    findOpenItemByEmail: async () => [
      {
        id: "9",
        fields: {
          TallySubmissionID: "tally-1",
          Notes: "",
          InquiryReceivedAt: "2026-01-01T00:00:00Z",
        },
      },
    ],
  });
  const sync = createPipelineSync({ sharepointClient: sp });

  const result = await sync.syncChatLead({
    submissionId: "chat-4",
    firstName: "Jane",
    lastName: "Doe",
    email: "jane@example.com",
    phone: " (415) 555-0199 ",
    service: "Trust Amendment",
    topic: "existing-plan",
  });

  assert.deepEqual(result, { ok: true, action: "updated", itemId: "9" });
  const fields = sp.calls.update[0].fields;
  assert.equal(fields.Phone, "(415) 555-0199");
  assert.equal(fields.DesiredProductCode, "TRUST_AMENDMENT");
  assert.equal(
    fields.Notes,
    "[Website Assistant: existing-plan] [chat:chat-4]",
  );
  assert.equal("TallySubmissionID" in fields, false);
});

function approvalSharepoint(fields, extra = {}) {
  return fakeSharepointClient({
    getPipelineItem: async (itemId) =>
      fields ? { id: itemId, ...extra, fields } : null,
  });
}

test("getLeadForApproval maps fields", async () => {
  const sp = approvalSharepoint(
    {
      FirstName: "Jane",
      LastName: "Doe",
      Email: "jane@example.com",
      DesiredProductLabel: "Complete Living Trust Package",
      Stage: "New Inquiry",
    },
    { webUrl: "https://example.sharepoint.com/items/9" },
  );
  const sync = createPipelineSync({ sharepointClient: sp });

  assert.deepEqual(await sync.getLeadForApproval("9"), {
    itemId: "9",
    firstName: "Jane",
    lastName: "Doe",
    email: "jane@example.com",
    service: "Complete Living Trust Package",
    stage: "New Inquiry",
    bookingLinkSentAt: null,
    bookingLinkSentBy: null,
    closedReason: null,
    stageChangedAt: null,
    webUrl: "https://example.sharepoint.com/items/9",
  });
});

test("getLeadForApproval maps ClosedReason and StageChangedAt when present", async () => {
  const sp = approvalSharepoint({
    FirstName: "Jane",
    LastName: "Doe",
    Email: "jane@example.com",
    DesiredProductLabel: "Will Only",
    Stage: "Not a Fit",
    ClosedReason: "Outside practice area",
    StageChangedAt: "2026-12-07T15:00:00.000Z",
  });
  const sync = createPipelineSync({ sharepointClient: sp });

  const lead = await sync.getLeadForApproval("9");
  assert.equal(lead.closedReason, "Outside practice area");
  assert.equal(lead.stageChangedAt, "2026-12-07T15:00:00.000Z");
  assert.equal(lead.webUrl, null);
});

test("getLeadForApproval returns null for a missing item", async () => {
  const sync = createPipelineSync({
    sharepointClient: approvalSharepoint(null),
  });
  assert.equal(await sync.getLeadForApproval("9"), null);
});

test("recordBookingLinkSent sets Stage when item is New Inquiry", async () => {
  const sp = approvalSharepoint({ Stage: "New Inquiry" });
  const sync = createPipelineSync({ sharepointClient: sp });

  await sync.recordBookingLinkSent("9", {
    by: "Michael",
    at: "2026-12-07T10:00:00.000Z",
  });

  assert.deepEqual(sp.calls.update[0], {
    itemId: "9",
    fields: {
      BookingLinkSentAt: "2026-12-07T10:00:00.000Z",
      BookingLinkSentBy: "Michael",
      Stage: "Booking Link Sent",
    },
  });
});

test("recordBookingLinkSent leaves Stage alone when item is Consult Scheduled", async () => {
  const sp = approvalSharepoint({ Stage: "Consult Scheduled" });
  const sync = createPipelineSync({ sharepointClient: sp });

  await sync.recordBookingLinkSent("9", {
    by: "Auto",
    at: "2026-12-07T10:00:00.000Z",
  });

  assert.deepEqual(sp.calls.update[0].fields, {
    BookingLinkSentAt: "2026-12-07T10:00:00.000Z",
    BookingLinkSentBy: "Auto",
  });
});

test("recordLeadDeclined sets Stage, PreviousStage, ClosedReason, and StageChangedAt", async () => {
  const sp = approvalSharepoint({ Stage: "New Inquiry" });
  const sync = createPipelineSync({ sharepointClient: sp });

  await sync.recordLeadDeclined("9", {
    stage: "Not a Fit",
    closedReason: "Outside practice area",
    at: "2026-12-07T18:00:00.000Z",
  });

  assert.deepEqual(sp.calls.update[0], {
    itemId: "9",
    fields: {
      Stage: "Not a Fit",
      PreviousStage: "Not a Fit",
      ClosedReason: "Outside practice area",
      StageChangedAt: "2026-12-07T18:00:00.000Z",
    },
  });
});
