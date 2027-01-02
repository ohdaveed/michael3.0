"use strict";

// Flow F — Weekday morning digest (docs/client-pipeline.md §Flow F,
// docs/superpowers/specs/2026-12-07-daily-digest-and-decline-design.md).
// Runs on a 5-minute check inside the single Railway process, deduplicated
// across restarts via a `digest:YYYY-MM-DD` Success row in Pipeline Activity.

const { logger: baseLogger } = require("./logger");
const { escapeHtml, safeHttpsUrl } = require("./html");

const DAY_MS = 24 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * DAY_MS;
const WEEKDAYS = new Set(["Mon", "Tue", "Wed", "Thu", "Fri"]);

function getLocalParts(date, timeZone = "America/Los_Angeles") {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const map = Object.fromEntries(
    fmt.formatToParts(date).map((p) => [p.type, p.value]),
  );
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    weekday: map.weekday,
    hour: Number(map.hour),
    minute: Number(map.minute),
    second: Number(map.second),
    dateKey: `${map.year}-${map.month}-${map.day}`,
    isWeekday: WEEKDAYS.has(map.weekday),
  };
}

function parseTimeHHMM(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || "").trim());
  if (!match) {
    throw new Error(`Invalid digest time "${value}" (expected HH:MM)`);
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    throw new Error(`Invalid digest time "${value}"`);
  }
  return { hour, minute };
}

function isWithinSendWindow(
  date,
  { timeZone = "America/Los_Angeles", sendTime = "07:30" } = {},
) {
  const parts = getLocalParts(date, timeZone);
  if (!parts.isWeekday) return false;
  const { hour, minute } = parseTimeHHMM(sendTime);
  const nowMinutes = parts.hour * 60 + parts.minute;
  const targetMinutes = hour * 60 + minute;
  return nowMinutes >= targetMinutes && nowMinutes < 12 * 60;
}

// Resolves 00:00:00 on the given local calendar date in `timeZone` as a UTC
// Date, handling PST/PDT transitions without external timezone libraries.
function localMidnightToDate(year, month, day, timeZone) {
  const targetUtcAsWall = Date.UTC(year, month - 1, day, 0, 0, 0);
  let ts = targetUtcAsWall;
  for (let i = 0; i < 3; i += 1) {
    const p = getLocalParts(new Date(ts), timeZone);
    const gotUtcAsWall = Date.UTC(
      p.year,
      p.month - 1,
      p.day,
      p.hour,
      p.minute,
      p.second,
    );
    const diff = targetUtcAsWall - gotUtcAsWall;
    if (diff === 0) break;
    ts += diff;
  }
  return new Date(ts);
}

// Counts weekday boundaries crossed between `startIso`'s local calendar date
// and `now`'s local calendar date in `timeZone`.
function businessDaysBetween(startIso, now, timeZone = "America/Los_Angeles") {
  const startMs = Date.parse(startIso);
  if (Number.isNaN(startMs)) return 0;
  const startParts = getLocalParts(new Date(startMs), timeZone);
  const endParts = getLocalParts(now, timeZone);
  const startDayUtc = Date.UTC(
    startParts.year,
    startParts.month - 1,
    startParts.day,
    12,
    0,
    0,
  );
  const endDayUtc = Date.UTC(
    endParts.year,
    endParts.month - 1,
    endParts.day,
    12,
    0,
    0,
  );
  if (endDayUtc <= startDayUtc) return 0;

  let count = 0;
  for (let t = startDayUtc; t < endDayUtc; t += DAY_MS) {
    const dow = new Date(t).getUTCDay();
    if (dow >= 1 && dow <= 5) count += 1;
  }
  return count;
}

// End of the 2-business-day window starting from today in `timeZone` (exclusive
// midnight). On Friday, business day 1 is Friday and business day 2 is Monday,
// so the end is Tuesday 00:00 local time.
function getTwoBusinessDayWindowEnd(now, timeZone = "America/Los_Angeles") {
  const parts = getLocalParts(now, timeZone);
  let weekdaysFound = 0;
  let offset = 0;
  while (weekdaysFound < 2) {
    const probe = new Date(
      Date.UTC(parts.year, parts.month - 1, parts.day + offset, 12, 0, 0),
    );
    const dow = probe.getUTCDay();
    if (dow >= 1 && dow <= 5) weekdaysFound += 1;
    if (weekdaysFound < 2) offset += 1;
  }
  const endProbe = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day + offset + 1, 12, 0, 0),
  );
  return localMidnightToDate(
    endProbe.getUTCFullYear(),
    endProbe.getUTCMonth() + 1,
    endProbe.getUTCDate(),
    timeZone,
  );
}

function formatLocalDateTime(iso, timeZone = "America/Los_Angeles") {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return String(iso || "");
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(ms));
}

function formatDateHeaders(now, timeZone = "America/Los_Angeles") {
  const shortParts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      month: "short",
      day: "numeric",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const longParts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "long",
      month: "short",
      day: "numeric",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return {
    shortDateLabel: `${shortParts.weekday} ${shortParts.month} ${shortParts.day}`,
    dateLabel: `${longParts.weekday}, ${longParts.month} ${longParts.day}`,
  };
}

function truncate(text, max = 200) {
  const clean = String(text || "").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 3)}...`;
}

function normalizePipelineItem(item) {
  const f = item.fields || {};
  const firstName = f.FirstName || "";
  const lastName = f.LastName || "";
  const name =
    `${firstName} ${lastName}`.trim() || f.Title || `Item ${item.id}`;
  return {
    itemId: String(item.id),
    name,
    service: f.DesiredProductLabel || "(not specified)",
    stage: f.Stage || "",
    inquiryReceivedAt: f.InquiryReceivedAt || null,
    bookingLinkSentAt: f.BookingLinkSentAt || null,
    consultStart: f.ConsultStart || null,
    consultEnd: f.ConsultEnd || null,
    stageChangedAt: f.StageChangedAt || null,
    questionnaireSentAt:
      f.OnboardingSent === true && f.IntakeReceived !== true
        ? // A send Michael recorded by hand has no date of its own.
          f.OnboardingSentAt || f.StageChangedAt || null
        : null,
    notes: f.Notes || "",
    webUrl: safeHttpsUrl(item.webUrl),
  };
}

function compareIsoAsc(a, b) {
  const ta = Date.parse(a || "");
  const tb = Date.parse(b || "");
  return (Number.isNaN(ta) ? 0 : ta) - (Number.isNaN(tb) ? 0 : tb);
}

function categorizeDigestItems({
  openItems = [],
  failedActivities = [],
  now = new Date(),
  timeZone = "America/Los_Angeles",
}) {
  const nowMs = now.getTime();
  const todayParts = getLocalParts(now, timeZone);
  const startOfTodayMs = localMidnightToDate(
    todayParts.year,
    todayParts.month,
    todayParts.day,
    timeZone,
  ).getTime();
  const twoBizEndMs = getTwoBusinessDayWindowEnd(now, timeZone).getTime();

  const newInquiries = [];
  const upcomingConsults = [];
  const pastConsults = [];
  const cancelledConsults = [];
  const unbookedApproved = [];
  const waitingOnIntake = [];

  for (const raw of openItems) {
    const item = normalizePipelineItem(raw);

    if (item.stage === "New Inquiry") {
      const businessDaysOld = businessDaysBetween(
        item.inquiryReceivedAt,
        now,
        timeZone,
      );
      newInquiries.push({
        ...item,
        businessDaysOld,
        slaBreached: businessDaysOld >= 2,
        needsReview: /\[NEEDS REVIEW/i.test(item.notes),
      });
      continue;
    }

    if (item.stage === "Consult Scheduled") {
      const startMs = Date.parse(item.consultStart || "");
      if (!Number.isNaN(startMs)) {
        const endMsRaw = Date.parse(item.consultEnd || "");
        const endMs = Number.isNaN(endMsRaw) ? startMs : endMsRaw;
        if (endMs < nowMs) {
          pastConsults.push(item);
        } else if (startMs >= startOfTodayMs && startMs < twoBizEndMs) {
          upcomingConsults.push(item);
        }
      }
      continue;
    }

    if (item.stage === "Consult Cancelled") {
      cancelledConsults.push(item);
      continue;
    }

    if (item.stage === "Booking Link Sent") {
      const businessDaysOld = businessDaysBetween(
        item.bookingLinkSentAt,
        now,
        timeZone,
      );
      if (businessDaysOld > 5) {
        unbookedApproved.push({ ...item, businessDaysOld });
      }
      continue;
    }

    if (item.stage === "Consult Held" || item.stage === "Intake Under Review") {
      const refIso = item.stageChangedAt || item.inquiryReceivedAt;
      const refMs = Date.parse(refIso || "");
      if (!Number.isNaN(refMs) && nowMs - refMs > SEVEN_DAYS_MS) {
        waitingOnIntake.push({
          ...item,
          daysOld: Math.floor((nowMs - refMs) / DAY_MS),
        });
      }
      continue;
    }

    if (item.stage === "Engaged (Accepted)") {
      const sentMs = Date.parse(item.questionnaireSentAt || "");
      if (!Number.isNaN(sentMs) && nowMs - sentMs > SEVEN_DAYS_MS) {
        waitingOnIntake.push({
          ...item,
          daysOld: Math.floor((nowMs - sentMs) / DAY_MS),
        });
      }
    }
  }

  newInquiries.sort((a, b) =>
    compareIsoAsc(a.inquiryReceivedAt, b.inquiryReceivedAt),
  );
  upcomingConsults.sort((a, b) =>
    compareIsoAsc(a.consultStart, b.consultStart),
  );
  pastConsults.sort((a, b) => compareIsoAsc(a.consultStart, b.consultStart));
  cancelledConsults.sort((a, b) =>
    compareIsoAsc(
      a.stageChangedAt || a.inquiryReceivedAt,
      b.stageChangedAt || b.inquiryReceivedAt,
    ),
  );
  unbookedApproved.sort((a, b) =>
    compareIsoAsc(a.bookingLinkSentAt, b.bookingLinkSentAt),
  );
  waitingOnIntake.sort((a, b) =>
    compareIsoAsc(
      a.stageChangedAt || a.inquiryReceivedAt,
      b.stageChangedAt || b.inquiryReceivedAt,
    ),
  );

  const errors = failedActivities.map((a) => {
    const f = a.fields || {};
    return {
      id: String(a.id || ""),
      timestamp: f.EventTimestamp || "",
      eventType: f.EventType || "",
      summary: f.Summary || "",
      errorDetails: truncate(f.ErrorDetails || "", 200),
    };
  });

  const stalledTotal =
    pastConsults.length +
    cancelledConsults.length +
    unbookedApproved.length +
    waitingOnIntake.length;

  return {
    newInquiries,
    upcomingConsults,
    stalled: {
      pastConsults,
      cancelledConsults,
      unbookedApproved,
      waitingOnIntake,
    },
    errors,
    counts: {
      newInquiries: newInquiries.length,
      upcomingConsults: upcomingConsults.length,
      stalled: stalledTotal,
      errors: errors.length,
    },
    isEmpty:
      newInquiries.length === 0 &&
      upcomingConsults.length === 0 &&
      stalledTotal === 0 &&
      errors.length === 0,
  };
}

function buildSubject({ shortDateLabel, summary }) {
  if (summary.isEmpty) {
    return `Daily pipeline digest — ${shortDateLabel} (all clear)`;
  }
  const c = summary.counts;
  const parts = [];
  if (c.newInquiries > 0) parts.push(`${c.newInquiries} new`);
  if (c.upcomingConsults > 0) {
    parts.push(
      `${c.upcomingConsults} ${c.upcomingConsults === 1 ? "consult" : "consults"}`,
    );
  }
  if (c.stalled > 0) parts.push(`${c.stalled} follow-up`);
  if (c.errors > 0) {
    parts.push(`${c.errors} ${c.errors === 1 ? "error" : "errors"}`);
  }
  return `Daily pipeline digest — ${shortDateLabel} (${parts.join(", ")})`;
}

function linkHtml(url, label, style) {
  return `<a href="${escapeHtml(url)}" style="${style}">${escapeHtml(label)}</a>`;
}

function buildDigestEmail({
  summary,
  dateLabel,
  shortDateLabel,
  timeZone = "America/Los_Angeles",
  buildApproveUrl = null,
  buildDeclineUrl = null,
}) {
  const subject = buildSubject({ shortDateLabel, summary });

  if (summary.isEmpty) {
    const clearLine = `All clear for ${dateLabel} — no open inquiries, upcoming consultations, stalled items, or system errors.`;
    const text = clearLine;
    const html = `
<div style="font-family:sans-serif;max-width:600px;margin:0 auto;color:#0b1d33">
  <h2 style="color:#0b1d33;margin-bottom:12px">Daily pipeline digest</h2>
  <div style="padding:16px;background:#f5f0e8;border-left:3px solid #c5a55a">
    ${escapeHtml(clearLine)}
  </div>
</div>`;
    return { subject, text, html };
  }

  const textLines = [`Daily pipeline digest — ${dateLabel}`, ""];
  const htmlSections = [];

  // 1. New inquiries
  if (summary.newInquiries.length > 0) {
    textLines.push(`NEW INQUIRIES (${summary.newInquiries.length})`);
    const itemsHtml = [];

    for (const item of summary.newInquiries) {
      const ageLabel = `${item.businessDaysOld} business ${item.businessDaysOld === 1 ? "day" : "days"}`;
      const approveUrl =
        !item.needsReview && buildApproveUrl
          ? buildApproveUrl(item.itemId)
          : null;
      const declineUrl =
        !item.needsReview && buildDeclineUrl
          ? buildDeclineUrl(item.itemId)
          : null;

      const flags = [];
      if (item.slaBreached) flags.push("2+ business days");
      if (item.needsReview) flags.push("NEEDS REVIEW");
      const flagSuffix = flags.length ? ` [${flags.join(", ")}]` : "";
      textLines.push(
        `- ${item.name} — ${item.service} (${ageLabel})${flagSuffix}`,
      );
      if (item.webUrl) textLines.push(`  SharePoint: ${item.webUrl}`);
      if (approveUrl) textLines.push(`  Approve: ${approveUrl}`);
      if (declineUrl) textLines.push(`  Decline: ${declineUrl}`);

      const badgeHtml = item.slaBreached
        ? ` <span style="display:inline-block;padding:2px 6px;background:#c62828;color:#ffffff;font-size:11px;border-radius:3px">2+ business days</span>`
        : "";
      const reviewBadgeHtml = item.needsReview
        ? ` <span style="display:inline-block;padding:2px 6px;background:#6b6559;color:#ffffff;font-size:11px;border-radius:3px">NEEDS REVIEW</span>`
        : "";
      const actionLinks = [];
      if (approveUrl) {
        actionLinks.push(
          linkHtml(
            approveUrl,
            "Approve",
            "display:inline-block;padding:7px 12px;background:#0b1d33;color:#ffffff;text-decoration:none;border-radius:4px;font-size:13px;margin-right:8px",
          ),
        );
      }
      if (declineUrl) {
        actionLinks.push(
          linkHtml(
            declineUrl,
            "Decline",
            "display:inline-block;padding:6px 11px;border:1px solid #6b6559;color:#6b6559;text-decoration:none;border-radius:4px;font-size:13px;margin-right:8px",
          ),
        );
      }
      if (item.webUrl) {
        actionLinks.push(
          linkHtml(
            item.webUrl,
            "Open in SharePoint",
            "color:#0b1d33;font-size:13px",
          ),
        );
      }

      itemsHtml.push(`
    <div style="padding:12px;margin-bottom:10px;background:#f5f0e8;border-left:3px solid ${item.slaBreached ? "#c62828" : "#c5a55a"}">
      <div><strong>${escapeHtml(item.name)}</strong> &mdash; ${escapeHtml(item.service)}${badgeHtml}${reviewBadgeHtml}</div>
      <div style="color:#6b6559;font-size:13px;margin-top:4px">Waiting ${escapeHtml(ageLabel)}</div>
      ${actionLinks.length ? `<div style="margin-top:10px">${actionLinks.join("")}</div>` : ""}
    </div>`);
    }

    textLines.push("");
    htmlSections.push(`
  <h3 style="color:#0b1d33;border-bottom:1px solid #c5a55a;padding-bottom:4px">New inquiries (${summary.newInquiries.length})</h3>
  ${itemsHtml.join("")}`);
  }

  // 2. Upcoming consultations
  if (summary.upcomingConsults.length > 0) {
    textLines.push(
      `UPCOMING CONSULTATIONS — NEXT 2 BUSINESS DAYS (${summary.upcomingConsults.length})`,
    );
    const itemsHtml = [];

    for (const item of summary.upcomingConsults) {
      const when = formatLocalDateTime(item.consultStart, timeZone);
      textLines.push(`- ${when} — ${item.name} (${item.service})`);
      if (item.webUrl) textLines.push(`  SharePoint: ${item.webUrl}`);

      const spLink = item.webUrl
        ? ` &middot; ${linkHtml(item.webUrl, "Open in SharePoint", "color:#0b1d33")}`
        : "";
      itemsHtml.push(`
    <div style="padding:10px 12px;margin-bottom:8px;background:#f5f0e8">
      <div style="font-weight:600;color:#0b1d33">${escapeHtml(when)}</div>
      <div style="margin-top:2px">${escapeHtml(item.name)} &mdash; ${escapeHtml(item.service)}${spLink}</div>
    </div>`);
    }

    textLines.push("");
    htmlSections.push(`
  <h3 style="color:#0b1d33;border-bottom:1px solid #c5a55a;padding-bottom:4px">Upcoming consultations (${summary.upcomingConsults.length})</h3>
  ${itemsHtml.join("")}`);
  }

  // 3. Needs follow-up / stalled items
  const stalledRows = [
    ...summary.stalled.pastConsults.map((item) => ({
      item,
      reason: `Past consultation (${formatLocalDateTime(item.consultStart, timeZone)}) — update stage`,
    })),
    ...summary.stalled.cancelledConsults.map((item) => ({
      item,
      reason: "Cancelled consultation — follow up or close",
    })),
    ...summary.stalled.unbookedApproved.map((item) => ({
      item,
      reason: `Booking link sent ${item.businessDaysOld} business days ago — not yet booked`,
    })),
    ...summary.stalled.waitingOnIntake.map((item) => ({
      item,
      reason:
        item.stage === "Engaged (Accepted)"
          ? `Questionnaire sent ${item.daysOld} days ago — not returned`
          : `${item.stage} for ${item.daysOld} days`,
    })),
  ];

  if (stalledRows.length > 0) {
    textLines.push(`NEEDS FOLLOW-UP (${stalledRows.length})`);
    const itemsHtml = [];

    for (const { item, reason } of stalledRows) {
      textLines.push(`- ${item.name} — ${item.service}: ${reason}`);
      if (item.webUrl) textLines.push(`  SharePoint: ${item.webUrl}`);

      const spLink = item.webUrl
        ? ` &middot; ${linkHtml(item.webUrl, "Open in SharePoint", "color:#0b1d33")}`
        : "";
      itemsHtml.push(`
    <div style="padding:10px 12px;margin-bottom:8px;background:#f5f0e8">
      <div><strong>${escapeHtml(item.name)}</strong> &mdash; ${escapeHtml(item.service)}${spLink}</div>
      <div style="color:#6b6559;font-size:13px;margin-top:4px">${escapeHtml(reason)}</div>
    </div>`);
    }

    textLines.push("");
    htmlSections.push(`
  <h3 style="color:#0b1d33;border-bottom:1px solid #c5a55a;padding-bottom:4px">Needs follow-up (${stalledRows.length})</h3>
  ${itemsHtml.join("")}`);
  }

  // 4. Automation errors (last 7 days)
  if (summary.errors.length > 0) {
    textLines.push(
      `AUTOMATION ERRORS — LAST 7 DAYS (${summary.errors.length})`,
    );
    const itemsHtml = [];

    for (const err of summary.errors) {
      const when = formatLocalDateTime(err.timestamp, timeZone);
      textLines.push(
        `- [${when}] ${err.eventType}: ${err.summary}${err.errorDetails ? ` (${err.errorDetails})` : ""}`,
      );
      itemsHtml.push(`
    <div style="padding:10px 12px;margin-bottom:8px;background:#f5f0e8;border-left:3px solid #c62828">
      <div style="font-size:12px;color:#6b6559">${escapeHtml(when)} &middot; ${escapeHtml(err.eventType)}</div>
      <div style="margin-top:2px">${escapeHtml(err.summary)}</div>
      ${err.errorDetails ? `<div style="font-size:12px;color:#c62828;margin-top:4px">${escapeHtml(err.errorDetails)}</div>` : ""}
    </div>`);
    }

    textLines.push("");
    htmlSections.push(`
  <h3 style="color:#c62828;border-bottom:1px solid #c62828;padding-bottom:4px">Automation errors (${summary.errors.length})</h3>
  ${itemsHtml.join("")}`);
  }

  const text = textLines.join("\n").trim();
  const html = `
<div style="font-family:sans-serif;max-width:600px;margin:0 auto;color:#0b1d33">
  <h2 style="color:#0b1d33;margin-bottom:4px">Daily pipeline digest</h2>
  <p style="margin-top:0;color:#6b6559">${escapeHtml(dateLabel)}</p>${htmlSections.join("")}
</div>`;

  return { subject, text, html };
}

function createDailyDigest({
  sharepointClient,
  activityClient,
  mailer,
  to,
  timeZone = "America/Los_Angeles",
  sendTime = "07:30",
  sendWhenEmpty = true,
  buildApproveUrl = null,
  buildDeclineUrl = null,
  now = () => new Date(),
  logger = baseLogger.child({ scope: "daily-digest" }),
}) {
  let lastSentDate = null;
  let inFlight = null;

  async function generate() {
    const currentNow = now();
    const parts = getLocalParts(currentNow, timeZone);
    const { dateLabel, shortDateLabel } = formatDateHeaders(
      currentNow,
      timeZone,
    );
    const sinceIso = new Date(
      currentNow.getTime() - SEVEN_DAYS_MS,
    ).toISOString();

    const [openItems, failedActivities] = await Promise.all([
      sharepointClient.listOpenPipelineItems(),
      activityClient.listRecentFailedActivities(sinceIso),
    ]);

    const summary = categorizeDigestItems({
      openItems,
      failedActivities,
      now: currentNow,
      timeZone,
    });
    const email = buildDigestEmail({
      summary,
      dateLabel,
      shortDateLabel,
      timeZone,
      buildApproveUrl,
      buildDeclineUrl,
    });

    return {
      dateKey: parts.dateKey,
      dateLabel,
      shortDateLabel,
      summary,
      email,
    };
  }

  async function executeRun({ force = false, record = true } = {}) {
    const currentNow = now();
    const parts = getLocalParts(currentNow, timeZone);
    const dateKey = parts.dateKey;
    const eventKey = `digest:${dateKey}`;

    if (!force) {
      if (!isWithinSendWindow(currentNow, { timeZone, sendTime })) {
        return { action: "outside-window", dateKey };
      }
      if (lastSentDate === dateKey) {
        return { action: "already-sent-cached", dateKey };
      }
      if (await activityClient.findSuccessByEventKey(eventKey)) {
        lastSentDate = dateKey;
        return { action: "already-sent", dateKey };
      }
    }

    const generated = await generate();
    const { summary, email } = generated;

    if (!force && summary.isEmpty && !sendWhenEmpty) {
      lastSentDate = dateKey;
      logger.info({ dateKey }, "daily digest skipped (empty)");
      return { action: "skipped-empty", dateKey };
    }

    const mailRes = await mailer.sendEmail({ to, ...email });
    if (!mailRes || !mailRes.ok) {
      logger.error({ dateKey }, "daily digest email failed");
      return { action: "failed", dateKey };
    }

    lastSentDate = dateKey;

    if (record) {
      const c = summary.counts;
      const summaryText = summary.isEmpty
        ? "all clear"
        : `${c.newInquiries} new, ${c.upcomingConsults} consults, ${c.stalled} follow-up, ${c.errors} errors`;
      try {
        await activityClient.recordActivity({
          pipelineItemId: null,
          eventType: "digest:daily",
          eventKey,
          actorOrFlow: "daily-digest",
          outcome: "Success",
          summary: `Daily digest sent (${summaryText})`,
        });
      } catch (err) {
        logger.error(
          { dateKey, err: err.message },
          "daily digest sent but activity recording failed",
        );
      }
    }

    logger.info({ dateKey, counts: summary.counts }, "daily digest sent");
    return { action: "sent", dateKey, counts: summary.counts };
  }

  function runOnce(options) {
    if (inFlight) return inFlight;
    inFlight = executeRun(options).finally(() => {
      inFlight = null;
    });
    return inFlight;
  }

  function start({ intervalMs = 5 * 60_000 } = {}) {
    const tick = () =>
      runOnce().catch((err) =>
        logger.error({ err: err.message }, "daily digest run failed"),
      );
    tick();
    const timer = setInterval(tick, intervalMs);
    timer.unref();
    return { stop: () => clearInterval(timer) };
  }

  return { generate, runOnce, start };
}

module.exports = {
  createDailyDigest,
  categorizeDigestItems,
  buildDigestEmail,
  getLocalParts,
  parseTimeHHMM,
  isWithinSendWindow,
  businessDaysBetween,
  getTwoBusinessDayWindowEnd,
  formatLocalDateTime,
};
