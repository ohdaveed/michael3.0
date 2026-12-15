"use strict";

const { mapLabelToCode } = require("./product-contract");
const { CLOSED_STAGES } = require("./sharepoint");
const DECLINED_STAGES = ["Declined", "Not a Fit"];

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
    if (!email || !String(email).trim()) {
      return { ok: true, action: "skipped-no-email" };
    }
    const openItems = await sharepointClient.findOpenItemByEmail(email);

    if (openItems.length > 1) {
      return flagMultipleMatches(sharepointClient, openItems);
    }

    if (openItems.length === 1) {
      const item = openItems[0];
      if (item.fields.TallySubmissionID === submissionId) {
        return { ok: true, action: "no-op-duplicate", itemId: item.id };
      }
      const updateFields = {
        FirstName: firstName,
        LastName: lastName,
        DesiredProductLabel: service,
        DesiredProductCode: mapLabelToCode(service),
        TallySubmissionID: submissionId,
      };
      if (phone && phone !== "(not provided)") {
        updateFields.Phone = phone;
      }
      await sharepointClient.updatePipelineItem(item.id, updateFields);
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
    itemId,
  }) {
    const bookingNotes = `Reschedule: ${rescheduleUrl}\nCancel: ${cancelUrl}`;
    const bookingFields = {
      Stage: "Consult Scheduled",
      ConsultStart: startTime,
      ConsultEnd: endTime,
      ConsultTimeZone: timeZone,
      CalendlyEventURI: eventUri,
      Notes: bookingNotes,
    };

    // itemId comes from the signed tag on the single-use link (server.js
    // verifies it). It finds the lead's own row even when they book under
    // another email address, which an email match cannot (audit #242).
    if (itemId) {
      const tagged = await sharepointClient.getPipelineItem(itemId);
      const f = (tagged && tagged.fields) || {};
      // Declined after the link went out: the link cannot be withdrawn, so
      // the booking is left off the closed row and reported to Michael
      // rather than opening a fresh row for a client he turned away.
      if (tagged && DECLINED_STAGES.includes(f.Stage)) {
        return {
          ok: true,
          action: "declined-booked",
          itemId,
          stage: f.Stage,
          closedReason: f.ClosedReason || "",
        };
      }
      if (tagged && !CLOSED_STAGES.includes(f.Stage)) {
        if (f.CalendlyEventURI === eventUri) {
          return { ok: true, action: "no-op-duplicate", itemId };
        }
        const otherEmail =
          email &&
          String(email).trim().toLowerCase() !==
            String(f.Email || "")
              .trim()
              .toLowerCase();
        const notes = [
          String(f.Notes || "").trim(),
          otherEmail ? `Booked in Calendly as ${String(email).trim()}` : "",
          bookingNotes,
        ]
          .filter(Boolean)
          .join("\n");
        await sharepointClient.updatePipelineItem(itemId, {
          ...bookingFields,
          Notes: notes,
        });
        return {
          ok: true,
          action: "updated",
          itemId,
          matchedBy: "booking-link",
          previousStart: f.ConsultStart || null,
        };
      }
    }

    if (!email || !String(email).trim()) {
      return { ok: true, action: "skipped-no-email" };
    }
    const openItems = await sharepointClient.findOpenItemByEmail(email);

    if (openItems.length > 1) {
      return flagMultipleMatches(sharepointClient, openItems);
    }

    if (openItems.length === 1) {
      const item = openItems[0];
      if (item.fields.CalendlyEventURI === eventUri) {
        return { ok: true, action: "no-op-duplicate", itemId: item.id };
      }
      const existingNotes = (item.fields && item.fields.Notes) || "";
      await sharepointClient.updatePipelineItem(item.id, {
        ...bookingFields,
        Notes: [existingNotes.trim(), bookingNotes].filter(Boolean).join("\n"),
      });
      // previousStart lets a reschedule notice say old -> new (Flow B).
      return {
        ok: true,
        action: "updated",
        itemId: item.id,
        previousStart: (item.fields && item.fields.ConsultStart) || null,
      };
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
    if (!eventUri || !String(eventUri).trim()) {
      return { ok: true, action: "no-matching-item" };
    }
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

  async function getLeadForApproval(itemId) {
    const item = await sharepointClient.getPipelineItem(itemId);
    if (!item) return null;
    const f = item.fields || {};
    return {
      itemId,
      firstName: f.FirstName || "",
      lastName: f.LastName || "",
      email: f.Email || "",
      service: f.DesiredProductLabel || "",
      stage: f.Stage || "",
      bookingLinkSentAt: f.BookingLinkSentAt || null,
      bookingLinkSentBy: f.BookingLinkSentBy || null,
      closedReason: f.ClosedReason || null,
      stageChangedAt: f.StageChangedAt || null,
      webUrl: item.webUrl || null,
    };
  }

  // Only a New Inquiry moves to Booking Link Sent; an item that has already
  // moved on (e.g. the client booked first) is never moved backwards.
  async function recordBookingLinkSent(itemId, { by, at }) {
    const item = await sharepointClient.getPipelineItem(itemId);
    const fields = { BookingLinkSentAt: at, BookingLinkSentBy: by };
    if (item && item.fields && item.fields.Stage === "New Inquiry") {
      fields.Stage = "Booking Link Sent";
    }
    await sharepointClient.updatePipelineItem(itemId, fields);
  }

  // Sets PreviousStage = stage in the same PATCH so Flow E treats this
  // update as a self-update no-op.
  async function recordLeadDeclined(itemId, { stage, closedReason, at }) {
    await sharepointClient.updatePipelineItem(itemId, {
      Stage: stage,
      PreviousStage: stage,
      ClosedReason: closedReason,
      StageChangedAt: at,
    });
  }

  return {
    syncTallyMessage,
    syncCalendlyBooking,
    syncCalendlyCancellation,
    syncChatLead,
    getLeadForApproval,
    recordBookingLinkSent,
    recordLeadDeclined,
  };
}

module.exports = { createPipelineSync };
