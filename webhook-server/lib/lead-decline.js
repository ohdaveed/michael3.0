"use strict";

// Closes a pipeline item that has no consultation booked yet (New Inquiry, or
// Booking Link Sent with the link unused) from Michael's new-lead email or
// daily digest, optionally emailing the client a decline notice when
// DECLINE_EMAIL_ENABLED=true.
//
// Runs under the shared per-item lock and re-reads the SharePoint item first,
// so double-clicks, stale digest links, and races with /approve/:itemId all
// serialize cleanly. SharePoint is updated after the email is accepted by the
// mailer; if that write fails, Michael receives an alert instead of risking a
// second client email.

const { createItemLock } = require("./pipeline-item-lock");
const { logger: baseLogger } = require("./logger");
const { CLOSED_STAGES } = require("./sharepoint");
const { DECLINE_REASONS, buildDeclineEmail } = require("./decline-email");

// Why a request cannot be declined from Michael's link, or null if it can.
// A request can be declined until a consultation is booked: at "New Inquiry",
// or at "Booking Link Sent" while the link is unused, so a conflict found
// after approval (or after the trust-package auto-approval) can still be
// closed (audit #242). Calendly cannot withdraw a /scheduling_links link, so
// the caller warns Michael that it still works.
function declineBlocker(lead) {
  if (CLOSED_STAGES.includes(lead.stage)) {
    return {
      status: "already-closed",
      lead,
      closedReason: lead.closedReason,
      closedAt: lead.stageChangedAt,
    };
  }
  if (lead.stage === "New Inquiry" || lead.stage === "Booking Link Sent") {
    return null;
  }
  if (lead.bookingLinkSentAt) {
    return {
      status: "booking-link-sent",
      lead,
      sentAt: lead.bookingLinkSentAt,
      sentBy: lead.bookingLinkSentBy,
    };
  }
  return { status: "wrong-stage", lead };
}

function createLeadDecline({
  pipelineSync,
  mailer,
  alertTo,
  activityClient = null,
  emailEnabled = false,
  itemLock = createItemLock(),
  now = () => new Date(),
  logger = baseLogger.child({ scope: "lead-decline" }),
}) {
  async function decline(itemId, { reason, includeReferral = false }) {
    const reasonConfig = Object.hasOwn(DECLINE_REASONS, reason)
      ? DECLINE_REASONS[reason]
      : null;
    if (!reasonConfig) return { status: "invalid-reason" };

    const lead = await pipelineSync.getLeadForApproval(itemId);
    if (!lead) return { status: "not-found" };
    const blocked = declineBlocker(lead);
    if (blocked) return blocked;
    const linkOutstanding = Boolean(lead.bookingLinkSentAt);

    const shouldEmail = Boolean(emailEnabled && reasonConfig.sendsEmail);
    if (shouldEmail) {
      if (!lead.email || !lead.email.includes("@")) {
        return { status: "no-email", lead };
      }
      const msg = buildDeclineEmail({
        firstName: lead.firstName,
        reason,
        includeReferral,
        linkSent: linkOutstanding,
      });
      const sent = await mailer.sendEmail({ to: lead.email, ...msg });
      if (!sent || !sent.ok) {
        logger.error({ itemId, reason }, "decline email failed");
        return { status: "failed", lead, stage: "email" };
      }
    }

    const closedAt = now().toISOString();
    let unrecorded = false;
    try {
      await pipelineSync.recordLeadDeclined(itemId, {
        stage: reasonConfig.stage,
        closedReason: reasonConfig.closedReason,
        at: closedAt,
      });
    } catch (err) {
      logger.error(
        { itemId, reason, err: err.message },
        shouldEmail
          ? "decline email sent but not recorded"
          : "decline SharePoint write failed",
      );
      if (!shouldEmail) {
        return { status: "failed", lead, stage: "sharepoint" };
      }
      unrecorded = true;
      try {
        await mailer.sendEmail({
          to: alertTo,
          subject: `[ALERT] Decline email sent but not recorded (item ${itemId})`,
          text: [
            `A decline email was sent for pipeline item ${itemId}, but`,
            `recording it in SharePoint failed: ${err.message}`,
            ``,
            `Set Stage to "${reasonConfig.stage}" and ClosedReason to "${reasonConfig.closedReason}" by hand.`,
          ].join("\n"),
        });
      } catch {
        // Alert failure already logged above.
      }
    }

    if (activityClient && !unrecorded) {
      try {
        await activityClient.recordActivity({
          pipelineItemId: itemId,
          eventType: "lead:declined",
          eventKey: `${itemId}|decline`,
          actorOrFlow: "lead-decline",
          outcome: "Success",
          summary: `Request closed (${reasonConfig.closedReason})`,
        });
      } catch (err) {
        logger.error(
          { itemId, err: err.message },
          "decline activity log failed",
        );
      }
    }

    logger.info(
      { itemId, reason, stage: reasonConfig.stage, emailed: shouldEmail },
      "lead declined",
    );
    return {
      status: "declined",
      lead,
      emailed: shouldEmail,
      ...(unrecorded ? { unrecorded: true } : {}),
      stage: reasonConfig.stage,
      closedReason: reasonConfig.closedReason,
      closedAt,
      ...(linkOutstanding ? { linkSentAt: lead.bookingLinkSentAt } : {}),
    };
  }

  function declineLead(itemId, options) {
    return itemLock.withItemLock(itemId, () => decline(itemId, options));
  }

  return { declineLead };
}

module.exports = { createLeadDecline, declineBlocker };
