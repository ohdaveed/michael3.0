"use strict";

// Marks a Client Pipeline row as having received its intake questionnaire.
//
// The submission arrives from Jotform at /webhooks/jotform-intake carrying a
// signed lead token (intake-token.js) that names its row. Only the token and
// the email address are read; the 13 pages of estate detail are left in
// Jotform, which is also where they stay, because the matter folder this spec
// wants them filed into does not exist until "Engaged (Accepted)".
//
// A valid signed token is the only thing that can identify a row. There is
// deliberately no lookup by email address: the questionnaire is a public form,
// so matching on an address alone would let anybody who knows a client's email
// mark that client's intake as received, which is the same harm the signature
// exists to prevent. Two checks stand between a submission and a write:
//   1. the signature must verify, so the row cannot be swapped for another;
//   2. the submitted email must match the one the row holds.
// The email check is not protection against a forwarded link, since the
// prefilled address travels in the same URL as the token. It catches a
// submission that does not belong to the row the token names.
// A submission that fails either check is emailed to Michael rather than
// dropped: a completed questionnaire nobody knows about is the worst outcome
// here.
//
// The lock is in-process, so send-once assumes the single Railway instance,
// the same assumption booking-approval.js documents.

const { logger: baseLogger } = require("./logger");

function sameEmail(a, b) {
  return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
}

function createIntakeReceipt({
  sharepoint,
  activity,
  itemLock,
  mailer,
  michaelEmail,
  tokens,
  now = () => new Date(),
  logger = baseLogger.child({ scope: "intake-receipt" }),
}) {
  if (!itemLock) {
    // Not defaulted: a fresh lock would not serialize against the stage
    // engine's writes to the same item.
    throw new Error("createIntakeReceipt requires the shared itemLock");
  }
  if (!tokens) {
    // Without them nothing can identify a row, so every submission would
    // become a manual entry. server.js builds them from the same secret that
    // registers the route, so they are always present in a real deployment.
    throw new Error("createIntakeReceipt requires intake tokens");
  }

  // Never interpolates the address into the message: logger.js redacts by key
  // name only, so an email in the text would sail through.
  function alert({ subject, lines, submissionId }) {
    return mailer.sendEmail({
      to: michaelEmail,
      subject,
      text: [
        ...lines,
        ``,
        `Jotform submission ID: ${submissionId}`,
        `Open that submission in Jotform to see who it came from.`,
      ].join("\n"),
    });
  }

  // Returns { item } on success, or { reason } naming why nothing may be
  // written. Every refusal reaches Michael, so a reason is not a dead end.
  async function resolve(leadToken, email, submissionId) {
    if (!leadToken) {
      // Every invite carries one, so this is either a client who found the
      // form another way or somebody submitting it uninvited.
      logger.warn({ submissionId }, "submission carries no lead token");
      return { reason: "no-token" };
    }
    const { itemId, status } = tokens.parse(leadToken);
    if (!itemId) {
      // A run of these means the form's hidden field is wrong, so the status
      // is worth logging even though the outcome is the same either way.
      logger.warn({ submissionId, status }, "lead token not usable");
      return { reason: "invalid-token" };
    }
    let item;
    try {
      item = await sharepoint.getPipelineItem(itemId);
    } catch (err) {
      if (err.status === 404) {
        logger.warn({ submissionId, itemId }, "lead token names a missing row");
        return { reason: "invalid-token" };
      }
      throw err;
    }
    if (!item) return { reason: "invalid-token" };
    const rowEmail = (item.fields && item.fields.Email) || "";
    if (!email || !rowEmail || !sameEmail(email, rowEmail)) {
      // Fails closed on a missing address on either side. A row that was sent
      // an invite has an email by construction, and the form prefills it.
      logger.error(
        { submissionId, itemId },
        "lead token and submitted email disagree",
      );
      return { reason: "email-mismatch" };
    }
    return { item };
  }

  async function mark(item, submissionId) {
    const eventKey = `intake-received:${submissionId}`;
    if (await activity.findSuccessByEventKey(eventKey)) {
      logger.info({ submissionId, itemId: item.id }, "already recorded");
      return { outcome: "duplicate", itemId: item.id };
    }
    await sharepoint.updatePipelineItem(item.id, {
      IntakeReceived: true,
      IntakeReceivedAt: now().toISOString(),
    });
    try {
      await activity.recordActivity({
        pipelineItemId: item.id,
        eventType: "Intake Received",
        eventKey,
        summary: `Intake questionnaire received (submission ${submissionId})`,
        outcome: "Success",
      });
    } catch (err) {
      logger.error(
        {
          submissionId,
          itemId: item.id,
          status: err.status,
          message: err.message,
        },
        "intake activity record failed",
      );
      await alert({
        subject: "[ALERT] Questionnaire marked received, activity log failed",
        lines: [
          `A questionnaire arrived and IntakeReceived was marked on pipeline item ${item.id},`,
          `but writing the Pipeline Activity audit entry failed (${err.status || "no status"}).`,
          ``,
          `Check SHAREPOINT_ACTIVITY_LIST_ID and Pipeline Activity list permissions.`,
        ],
        submissionId,
      });
      return { outcome: "recorded", itemId: item.id };
    }
    logger.info({ submissionId, itemId: item.id }, "intake recorded");
    return { outcome: "recorded", itemId: item.id };
  }

  async function recordIntakeReceived({ leadToken, email = "", submissionId }) {
    try {
      const { item, reason } = await resolve(leadToken, email, submissionId);
      if (reason === "email-mismatch") {
        await alert({
          subject: "[NEEDS MANUAL ENTRY] Questionnaire does not match its row",
          lines: [
            `A questionnaire arrived with a valid link for one pipeline item`,
            `but not the email address that item holds, so nothing was`,
            `marked. Check who sent it before recording intake by hand.`,
          ],
          submissionId,
        });
        return { outcome: "unmatched", reason };
      }
      if (reason) {
        await alert({
          subject:
            "[NEEDS MANUAL ENTRY] Questionnaire received, no matching row",
          lines: [
            `A questionnaire arrived without a usable link to a Client`,
            `Pipeline item, so no row was marked as received. Check who sent`,
            `it before recording intake by hand, or the client will keep`,
            `getting reminders.`,
          ],
          submissionId,
        });
        return { outcome: "unmatched", reason };
      }
      return await itemLock.withItemLock(item.id, () =>
        mark(item, submissionId),
      );
    } catch (err) {
      // Most likely the IntakeReceived columns do not exist on the list yet,
      // which Graph answers with a 400. Never swallow it: the client has
      // filled in 14 pages and nobody would know.
      // `message` is a redacted key and `err` is not (lib/logger.js). The
      // Graph error text embeds the request path and the response body, so
      // logging it under `err` risks printing client detail in plaintext.
      // Branch on status instead.
      logger.error(
        { submissionId, status: err.status, message: err.message },
        "intake receipt failed",
      );
      await alert({
        subject: "[ALERT] Questionnaire received but not recorded",
        lines: [
          `A questionnaire arrived but recording it failed.`,
          `SharePoint returned: ${err.status || "no status"}.`,
          ``,
          `If that is 400, the Client Pipeline list is probably missing the`,
          `IntakeReceived and IntakeReceivedAt columns. Add them, then mark`,
          `this one by hand.`,
        ],
        submissionId,
      });
      return { outcome: "failed" };
    }
  }

  return { recordIntakeReceived };
}

module.exports = { createIntakeReceipt };
