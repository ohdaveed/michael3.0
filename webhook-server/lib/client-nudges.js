"use strict";

// Flow G — capped client reminders (docs/client-pipeline.md §Flow G).
//
// A scheduled checker, not per-item delays. Once each weekday it looks for two
// stalls and emails the client a reminder:
//
//   booking — "Booking Link Sent" with no consultation booked, 3 and 6 business
//             days after BookingLinkSentAt. Each reminder carries a fresh
//             single-use link, tagged to the row like the first one.
//   intake  — "Engaged (Accepted)", questionnaire sent (OnboardingSent) but
//             not received (IntakeReceived), 5 and 10 business days after
//             OnboardingSentAt.
//
// At most two reminders per kind per row, and never two closer together than
// the first threshold. The Pipeline Activity list is the count and the
// send-once record (EventKey `nudge:<kind>:<itemId>:<n>`), so no new columns
// are needed on the Client Pipeline list. Stop conditions come from the stage:
// a row that books, receives intake, moves stage or closes no longer matches.
// Michael can stop reminders for one row by putting [NO NUDGE] in its Notes.
//
// Copy is DRAFT pending Michael's approval [D17]; server.js only starts this
// when CLIENT_NUDGES_ENABLED is "true".

const { logger: baseLogger } = require("./logger");
const { escapeHtml } = require("./html");
const {
  getLocalParts,
  parseTimeHHMM,
  businessDaysBetween,
} = require("./daily-digest");
const {
  bookingButtonHtml,
  plainLinkHtml,
  SIGN_OFF_TEXT,
  SIGN_OFF_HTML,
} = require("./lead-ack");
const { prefillBookingUrl, bookingTagFor } = require("./booking-approval");
const { buildIntakeInviteUrl } = require("./intake-invite");
const { createItemLock } = require("./pipeline-item-lock");

const MAX_NUDGES = 2;
const THRESHOLDS = { booking: 3, intake: 5 };
const SUPPRESS_RE = /\[NO NUDGES?\]/i;
const WINDOW_END_MINUTES = 17 * 60;

function eventKeyFor(kind, itemId, number) {
  return `nudge:${kind}:${itemId}:${number}`;
}

// Which reminder, if any, this row is due for by its age alone. The ledger
// then decides whether that number was already sent.
function nudgeCandidate(
  item,
  now,
  timeZone = "America/Los_Angeles",
  thresholds = THRESHOLDS,
) {
  const f = (item && item.fields) || {};
  if (SUPPRESS_RE.test(f.Notes || "")) return null;
  const email = f.Email && f.Email.includes("@") ? f.Email.trim() : "";
  if (!email) return null;

  let kind = null;
  let refIso = null;
  if (f.Stage === "Booking Link Sent" && f.BookingLinkSentAt) {
    if (f.ConsultStart || f.CalendlyEventURI) return null;
    kind = "booking";
    refIso = f.BookingLinkSentAt;
  } else if (
    f.Stage === "Engaged (Accepted)" &&
    f.OnboardingSent === true &&
    f.IntakeReceived !== true &&
    f.OnboardingSentAt
  ) {
    kind = "intake";
    refIso = f.OnboardingSentAt;
  }
  if (!kind) return null;

  const businessDays = businessDaysBetween(refIso, now, timeZone);
  const dueNumber = Math.min(
    MAX_NUDGES,
    Math.floor(businessDays / thresholds[kind]),
  );
  if (dueNumber < 1) return null;
  return { kind, itemId: String(item.id), email, businessDays, dueNumber };
}

function isWithinNudgeWindow(
  date,
  { timeZone = "America/Los_Angeles", sendTime = "10:00" } = {},
) {
  const parts = getLocalParts(date, timeZone);
  if (!parts.isWeekday) return false;
  const { hour, minute } = parseTimeHHMM(sendTime);
  const nowMinutes = parts.hour * 60 + parts.minute;
  return nowMinutes >= hour * 60 + minute && nowMinutes < WINDOW_END_MINUTES;
}

function buildBookingNudgeEmail({ firstName, bookingUrl, number }) {
  const greeting = firstName ? `Hello ${firstName},` : "Hello,";
  const last = number >= MAX_NUDGES;
  const opening = last
    ? `This is a last reminder that Michael would still like to meet with you.`
    : `A quick reminder that Michael would like to meet with you about your`;
  const openingRest = last
    ? `If you would still like a consultation, please choose a time:`
    : `estate planning request. Please choose a time that works for you:`;

  const text = [
    greeting,
    ``,
    opening,
    openingRest,
    ``,
    bookingUrl,
    ``,
    `This link is new and works once. If none of the times suit you, or you`,
    `have decided not to go ahead, reply to this email and let us know.`,
    ``,
    SIGN_OFF_TEXT,
  ].join("\n");

  const html = `
<div style="font-family:sans-serif;max-width:600px;margin:0 auto;color:#0b1d33">
  <p>${escapeHtml(greeting)}</p>
  <p>${escapeHtml(`${opening} ${openingRest}`.replace(/:$/, "."))}</p>
  ${bookingButtonHtml(bookingUrl)}
  <p>
    This link is new and works once. If none of the times suit you, or you
    have decided not to go ahead, reply to this email and let us know.
  </p>
  <p style="margin-top:24px;font-size:12px;color:#9a9088">
    ${SIGN_OFF_HTML}
  </p>
</div>`;

  return {
    subject: last
      ? "Last reminder: choose a time for your consultation with Michael Lehr"
      : "Reminder: choose a time for your consultation with Michael Lehr",
    text,
    html,
  };
}

function buildIntakeNudgeEmail({ firstName, intakeUrl, number }) {
  const greeting = firstName ? `Hello ${firstName},` : "Hello,";
  const last = number >= MAX_NUDGES;
  const opening = last
    ? `This is a last reminder about your estate planning questionnaire.`
    : `A quick reminder about your estate planning questionnaire.`;
  const body = [
    `Michael needs it before he can prepare your plan. It takes about 20-30`,
    `minutes, and you can save your progress and come back to it.`,
  ];

  const text = [
    greeting,
    ``,
    opening,
    ...body,
    ``,
    `Continue here: ${intakeUrl}`,
    ``,
    `If you have questions, or have already sent it, reply to this email.`,
    ``,
    SIGN_OFF_TEXT,
  ].join("\n");

  const html = `
<div style="font-family:sans-serif;max-width:600px;margin:0 auto;color:#0b1d33">
  <p>${escapeHtml(greeting)}</p>
  <p>
    ${escapeHtml(opening)} Michael needs it before he can prepare your plan.
    It takes about 20&ndash;30 minutes, and you can save your progress and
    come back to it.
  </p>
  <div style="margin:24px 0;padding:16px;background:#f5f0e8;border-left:3px solid #c5a55a">
    <a href="${escapeHtml(intakeUrl)}" style="color:#0b1d33;font-weight:600">Continue your questionnaire</a>
  </div>
  ${plainLinkHtml(intakeUrl)}
  <p>If you have questions, or have already sent it, reply to this email.</p>
  <p style="margin-top:24px;font-size:12px;color:#9a9088">
    ${SIGN_OFF_HTML}
  </p>
</div>`;

  return {
    subject: last
      ? "Last reminder: your estate planning questionnaire"
      : "Reminder: your estate planning questionnaire",
    text,
    html,
  };
}

function createClientNudges({
  sharepointClient,
  activityClient,
  mailer,
  alertTo,
  calendly = null,
  bookingTokens = null,
  intakeInvite = {},
  itemLock = createItemLock(),
  timeZone = "America/Los_Angeles",
  sendTime = "10:00",
  thresholds = THRESHOLDS,
  now = () => new Date(),
  logger = baseLogger.child({ scope: "client-nudges" }),
}) {
  const kindsEnabled = {
    booking: Boolean(calendly),
    intake: Boolean(intakeInvite.formUrl),
  };
  // Keys sent by this process whose ledger write failed: never sent twice
  // while it runs, and Michael is alerted to record them by hand.
  const sentKeys = new Set();
  let lastCompletedDate = null;
  let inFlight = null;

  // The next reminder number for this row, or 0 when none is due: the first
  // unsent number up to the due one, held back while the previous reminder
  // is younger than the kind's threshold.
  async function nextNumber(candidate, currentNow) {
    for (let n = 1; n <= candidate.dueNumber; n += 1) {
      const key = eventKeyFor(candidate.kind, candidate.itemId, n);
      if (sentKeys.has(key)) continue;
      const row = await activityClient.findSuccessByEventKey(key);
      if (row) continue;
      if (n > 1) {
        const prev = await activityClient.findSuccessByEventKey(
          eventKeyFor(candidate.kind, candidate.itemId, n - 1),
        );
        const prevAt = prev && prev.fields && prev.fields.EventTimestamp;
        if (
          prevAt &&
          businessDaysBetween(prevAt, currentNow, timeZone) <
            thresholds[candidate.kind]
        ) {
          return 0;
        }
      }
      return n;
    }
    return 0;
  }

  async function buildEmail(kind, item, number) {
    const f = item.fields || {};
    const client = {
      firstName: f.FirstName,
      lastName: f.LastName,
      email: f.Email.trim(),
    };
    if (kind === "booking") {
      const calendlyUrl = await calendly.createSingleUseLink();
      const bookingUrl = prefillBookingUrl(
        calendlyUrl,
        client,
        bookingTokens ? bookingTagFor(bookingTokens, item.id) : undefined,
      );
      return buildBookingNudgeEmail({
        firstName: f.FirstName,
        bookingUrl,
        number,
      });
    }
    const intakeUrl = buildIntakeInviteUrl(intakeInvite.formUrl, {
      ...client,
      phone: f.Phone,
      leadToken: intakeInvite.tokens
        ? intakeInvite.tokens.format(item.id)
        : undefined,
    });
    return buildIntakeNudgeEmail({
      firstName: f.FirstName,
      intakeUrl,
      number,
    });
  }

  // Re-reads the row under the shared pipeline lock, so a booking, intake
  // receipt or stage change that lands mid-run stops the reminder.
  async function nudgeItem(itemId, currentNow) {
    return itemLock.withItemLock(itemId, async () => {
      const item = await sharepointClient.getPipelineItem(itemId);
      const candidate = item
        ? nudgeCandidate(item, currentNow, timeZone, thresholds)
        : null;
      if (!candidate || !kindsEnabled[candidate.kind]) return null;
      const number = await nextNumber(candidate, currentNow);
      if (!number) return null;

      const { kind } = candidate;
      const eventKey = eventKeyFor(kind, itemId, number);
      let email;
      try {
        email = await buildEmail(kind, item, number);
      } catch (err) {
        logger.error(
          { itemId, kind, number, status: err.status, err: err.message },
          "reminder not built",
        );
        return { itemId, kind, number, action: "failed" };
      }

      const sent = await mailer.sendEmail({ to: candidate.email, ...email });
      if (!sent || !sent.ok) {
        logger.error({ itemId, kind, number }, "reminder email failed");
        return { itemId, kind, number, action: "failed" };
      }
      sentKeys.add(eventKey);

      try {
        await activityClient.recordActivity({
          pipelineItemId: itemId,
          eventType: `nudge:${kind}`,
          eventKey,
          actorOrFlow: "client-nudges",
          outcome: "Success",
          summary: `${kind === "booking" ? "Booking" : "Questionnaire"} reminder ${number} of ${MAX_NUDGES} sent (${candidate.businessDays} business days)`,
        });
      } catch (err) {
        logger.error(
          { itemId, kind, number, err: err.message },
          "reminder sent but not recorded",
        );
        await mailer.sendEmail({
          to: alertTo,
          subject: `[ALERT] Client reminder sent but not recorded (item ${itemId})`,
          text: [
            `Reminder ${number} (${kind}) was emailed for pipeline item ${itemId},`,
            `but recording it in Pipeline Activity failed: ${err.message}`,
            ``,
            `Add a Success row with EventKey ${eventKey} by hand, or the client`,
            `may get the same reminder again after a restart. To stop all`,
            `reminders for this row, put [NO NUDGE] in its Notes.`,
          ].join("\n"),
        });
      }
      logger.info({ itemId, kind, number }, "client reminder sent");
      return { itemId, kind, number, action: "sent" };
    });
  }

  async function executeRun({ force = false } = {}) {
    const currentNow = now();
    const dateKey = getLocalParts(currentNow, timeZone).dateKey;
    if (!force) {
      if (!isWithinNudgeWindow(currentNow, { timeZone, sendTime })) {
        return { action: "outside-window", dateKey, results: [] };
      }
      if (lastCompletedDate === dateKey) {
        return { action: "already-ran", dateKey, results: [] };
      }
    }

    const openItems = await sharepointClient.listOpenPipelineItems();
    const due = openItems
      .map((item) => nudgeCandidate(item, currentNow, timeZone, thresholds))
      .filter((c) => c && kindsEnabled[c.kind]);

    const results = [];
    for (const candidate of due) {
      try {
        const result = await nudgeItem(candidate.itemId, currentNow);
        if (result) results.push(result);
      } catch (err) {
        logger.error(
          { itemId: candidate.itemId, err: err.message },
          "client reminder check failed",
        );
        results.push({ itemId: candidate.itemId, action: "failed" });
      }
    }

    // A failure leaves the day open so the next tick retries it; the ledger
    // keeps anything already sent from going out twice.
    if (!results.some((r) => r.action === "failed")) {
      lastCompletedDate = dateKey;
    }
    const sent = results.filter((r) => r.action === "sent").length;
    if (sent > 0 || results.length > 0) {
      logger.info({ dateKey, sent, checked: due.length }, "client reminders");
    }
    return { action: "ran", dateKey, results };
  }

  function runOnce(options) {
    if (inFlight) return inFlight;
    inFlight = executeRun(options).finally(() => {
      inFlight = null;
    });
    return inFlight;
  }

  function start({ intervalMs = 15 * 60_000 } = {}) {
    const tick = () =>
      runOnce().catch((err) =>
        logger.error({ err: err.message }, "client reminder run failed"),
      );
    tick();
    const timer = setInterval(tick, intervalMs);
    timer.unref();
    return { stop: () => clearInterval(timer) };
  }

  return { runOnce, start, kindsEnabled };
}

module.exports = {
  createClientNudges,
  nudgeCandidate,
  isWithinNudgeWindow,
  buildBookingNudgeEmail,
  buildIntakeNudgeEmail,
  eventKeyFor,
  MAX_NUDGES,
  THRESHOLDS,
};
