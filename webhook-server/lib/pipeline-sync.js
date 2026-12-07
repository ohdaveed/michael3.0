"use strict";

const { mapLabelToCode } = require("./product-contract");

function newestFirst(items) {
  return [...items].sort(
    (a, b) =>
      new Date(b.fields.InquiryReceivedAt) -
      new Date(a.fields.InquiryReceivedAt),
  );
}

async function flagMultipleMatches(sharepointClient, openItems) {
  const newest = newestFirst(openItems)[0];
  const notes =
    `${newest.fields.Notes || ""}\n[NEEDS REVIEW: multiple open matters for this email]`.trim();
  await sharepointClient.updatePipelineItem(newest.id, { Notes: notes });
  return { ok: true, action: "flagged-multiple", itemId: newest.id };
}

function buildChatNoteTag(submissionId, topic) {
  const cleanTopic = typeof topic === "string" ? topic.trim() : "";
  const prefix = cleanTopic
    ? `[Website Assistant: ${cleanTopic}]`
    : "[Website Assistant]";
  const chatTag = submissionId ? `[chat:${submissionId}]` : "";
  return [prefix, chatTag].filter(Boolean).join(" ");
}

function createPipelineSync({ sharepointClient }) {
  async function syncTallyMessage({
    submissionId,
    firstName,
    lastName,
    email,
    phone,
    service,
  }) {
    const openItems = await sharepointClient.findOpenItemByEmail(email);

    if (openItems.length > 1) {
      return flagMultipleMatches(sharepointClient, openItems);
    }

    if (openItems.length === 1) {
      const item = openItems[0];
      if (item.fields.TallySubmissionID === submissionId) {
        return { ok: true, action: "no-op-duplicate", itemId: item.id };
      }
      await sharepointClient.updatePipelineItem(item.id, {
        FirstName: firstName,
        LastName: lastName,
        Phone: phone,
        DesiredProductLabel: service,
        DesiredProductCode: mapLabelToCode(service),
        TallySubmissionID: submissionId,
      });
      return { ok: true, action: "updated", itemId: item.id };
    }

    const created = await sharepointClient.createPipelineItem({
      Title: `${lastName}, ${firstName} — ${service}`,
      FirstName: firstName,
      LastName: lastName,
      Email: email,
      Phone: phone,
      Source: "Website Message",
      DesiredProductLabel: service,
      DesiredProductCode: mapLabelToCode(service),
      TallySubmissionID: submissionId,
      Stage: "New Inquiry",
      InquiryReceivedAt: new Date().toISOString(),
    });
    return { ok: true, action: "created", itemId: created.id };
  }

  async function syncCalendlyBooking({
    eventUri,
    name,
    email,
    startTime,
    endTime,
    timeZone,
    cancelUrl,
    rescheduleUrl,
  }) {
    const openItems = await sharepointClient.findOpenItemByEmail(email);

    if (openItems.length > 1) {
      return flagMultipleMatches(sharepointClient, openItems);
    }

    const bookingFields = {
      Stage: "Consult Scheduled",
      ConsultStart: startTime,
      ConsultEnd: endTime,
      ConsultTimeZone: timeZone,
      CalendlyEventURI: eventUri,
      Notes: `Reschedule: ${rescheduleUrl}\nCancel: ${cancelUrl}`,
    };

    if (openItems.length === 1) {
      const item = openItems[0];
      if (item.fields.CalendlyEventURI === eventUri) {
        return { ok: true, action: "no-op-duplicate", itemId: item.id };
      }
      await sharepointClient.updatePipelineItem(item.id, bookingFields);
      return { ok: true, action: "updated", itemId: item.id };
    }

    const [firstName, ...rest] = name.split(" ");
    const lastName = rest.join(" ") || "(unknown)";
    const created = await sharepointClient.createPipelineItem({
      Title: `${lastName}, ${firstName} — Consultation`,
      FirstName: firstName,
      LastName: lastName,
      Email: email,
      Source: "Booking",
      InquiryReceivedAt: new Date().toISOString(),
      ...bookingFields,
    });
    return { ok: true, action: "created", itemId: created.id };
  }

  async function syncCalendlyCancellation({ eventUri }) {
    const item = await sharepointClient.findItemByCalendlyEventUri(eventUri);
    if (!item) {
      return { ok: true, action: "no-matching-item" };
    }
    await sharepointClient.updatePipelineItem(item.id, {
      Stage: "Consult Cancelled",
    });
    return { ok: true, action: "cancelled", itemId: item.id };
  }

  async function syncChatLead({
    submissionId,
    firstName,
    lastName,
    email,
    phone,
    service,
    topic,
  }) {
    if (!email || !String(email).trim()) {
      return { ok: true, action: "skipped-no-email" };
    }

    const openItems = await sharepointClient.findOpenItemByEmail(email);

    if (openItems.length > 1) {
      return flagMultipleMatches(sharepointClient, openItems);
    }

    const noteTag = buildChatNoteTag(submissionId, topic);
    const cleanPhone = typeof phone === "string" ? phone.trim() : "";

    if (openItems.length === 1) {
      const item = openItems[0];
      const existingNotes = (item.fields && item.fields.Notes) || "";
      if (submissionId && existingNotes.includes(`[chat:${submissionId}]`)) {
        return { ok: true, action: "no-op-duplicate", itemId: item.id };
      }

      const updateFields = {
        FirstName: firstName,
        LastName: lastName,
        DesiredProductLabel: service,
        DesiredProductCode: mapLabelToCode(service),
        Notes: [existingNotes.trim(), noteTag].filter(Boolean).join("\n"),
      };
      if (cleanPhone) {
        updateFields.Phone = cleanPhone;
      }

      await sharepointClient.updatePipelineItem(item.id, updateFields);
      return { ok: true, action: "updated", itemId: item.id };
    }

    const createFields = {
      Title: `${lastName}, ${firstName} — ${service}`,
      FirstName: firstName,
      LastName: lastName,
      Email: email,
      Source: "Website Message",
      DesiredProductLabel: service,
      DesiredProductCode: mapLabelToCode(service),
      Stage: "New Inquiry",
      Notes: noteTag,
      InquiryReceivedAt: new Date().toISOString(),
    };
    if (cleanPhone) {
      createFields.Phone = cleanPhone;
    }

    const created = await sharepointClient.createPipelineItem(createFields);
    return { ok: true, action: "created", itemId: created.id };
  }

  return {
    syncTallyMessage,
    syncCalendlyBooking,
    syncCalendlyCancellation,
    syncChatLead,
  };
}

module.exports = { createPipelineSync };
