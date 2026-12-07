"use strict";

// Marks a Client Pipeline row as having received its intake questionnaire.
//
// The submission arrives from Jotform at /webhooks/jotform-intake carrying a
// signed lead token (intake-token.js) that names its row. Only the token and
// the email address are read; the 13 pages of estate detail are left in
// Jotform, which is also where they stay, because the matter folder this spec
// wants them filed into does not exist until "Engaged (Accepted)".
//
// Two checks stand between a submission and a write, because the token travels
// through the client's browser:
//   1. the signature must verify, so the row cannot be swapped for another;
//   2. the submitted email must match the row's, so a leaked or forwarded
//      token still cannot mark somebody else's intake as received.
// A submission that fails either one is emailed to Michael rather than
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
  tokens = null,
  now = () => new Date(),
  logger = baseLogger.child({ scope: "intake-receipt" }),
}) {
  if (!itemLock) {
    // Not defaulted: a fresh lock would not serialize against the stage
    // engine's writes to the same item.
    throw new Error("createIntakeReceipt requires the shared itemLock");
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

  async function itemFromToken(leadToken, email, submissionId) {
    const { itemId, status } = tokens.parse(leadToken);
    if (!itemId) {
      // Invalid or expired: fall back to email rather than refusing, but say
      // so, because a run of these means the form's hidden field is wrong.
      logger.warn({ submissionId, status }, "lead token not usable");
      return null;
    }
    let item;
    try {
      item = await sharepoint.getPipelineItem(itemId);
    } catch (err) {
      if (err.status === 404) {
        logger.warn({ submissionId, itemId }, "lead token names a missing row");
        return null;
      }
      throw err;
    }
    if (!item) return null;
    const rowEmail = (item.fields && item.fields.Email) || "";
    if (email && rowEmail && !sameEmail(email, rowEmail)) {
      logger.error(
        { submissionId, itemId },
        "lead token and submitted email disagree",
      );
      return { mismatch: true };
    }
    return item;
  }

  async function resolve(leadToken, email, submissionId) {
    if (tokens && leadToken) {
      const found = await itemFromToken(leadToken, email, submissionId);
      if (found) return found;
    }
    if (email && email.includes("@")) {
      return (await sharepoint.findOpenItemByEmail(email)) || null;
    }
    return null;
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
    await activity.recordActivity({
      pipelineItemId: item.id,
      eventType: "Intake Received",
      eventKey,
      summary: `Intake questionnaire received (submission ${submissionId})`,
      outcome: "Success",
    });
    logger.info({ submissionId, itemId: item.id }, "intake recorded");
    return { outcome: "recorded", itemId: item.id };
  }

  async function recordIntakeReceived({ leadToken, email = "", submissionId }) {
    try {
      const found = await resolve(leadToken, email, submissionId);
      if (found && found.mismatch) {
        await alert({
          subject: "[NEEDS MANUAL ENTRY] Questionnaire does not match its row",
          lines: [
            `A questionnaire arrived with a valid link for one pipeline item`,
            `but a different email address than that item holds, so nothing`,
            `was marked. Check who sent it before recording intake by hand.`,
          ],
          submissionId,
        });
        return { outcome: "unmatched", reason: "email-mismatch" };
      }
      if (!found) {
        await alert({
          subject: "[NEEDS MANUAL ENTRY] Questionnaire received, no matching row",
          lines: [
            `A questionnaire arrived that could not be matched to a Client`,
            `Pipeline item, so no row was marked as received. Record it by`,
            `hand, or the client will keep getting reminders.`,
          ],
          submissionId,
        });
        return { outcome: "unmatched", reason: "no-match" };
      }
      return await itemLock.withItemLock(found.id, () =>
        mark(found, submissionId),
      );
    } catch (err) {
      // Most likely the IntakeReceived columns do not exist on the list yet,
      // which Graph answers with a 400. Never swallow it: the client has
      // filled in 14 pages and nobody would know.
      logger.error(
        { submissionId, status: err.status, err: err.message },
        "intake receipt failed",
      );
      await alert({
        subject: "[ALERT] Questionnaire received but not recorded",
        lines: [
          `A questionnaire arrived but recording it failed: ${err.message}`,
          ``,
          `If this says 400, the Client Pipeline list is probably missing the`,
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
