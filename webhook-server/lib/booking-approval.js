"use strict";

// Sends a lead its single-use Calendly booking link at most once, whether
// Michael approved the request from his email or the trust-package rule
// approved it automatically.
//
// Everything runs under a per-item lock and re-reads the SharePoint item
// first, so a double-click, a refresh, or an approval of a lead that was
// already auto-sent finds BookingLinkSentAt set and sends nothing. The item is
// marked only after the mailer accepts the email; if that write fails, Michael
// is alerted instead of the client being emailed again.
//
// The lock is in-process: the send-once guarantee assumes a single instance
// (README "Deploy to Railway"). Scaling out would need a conditional
// SharePoint write to claim the item before sending.

const { createItemLock } = require("./pipeline-item-lock");
const { logger: baseLogger } = require("./logger");

// Calendly fills the booking form's name and email from these documented
// query parameters. The phone number is deliberately not sent: Calendly has
// no documented parameter for the "Send text messages to" field, and
// `location=` would steer clients who want Zoom or Teams toward a phone call.
//
// `tag`, when given, goes in utm_content: Calendly hides UTM values from the
// booking form and returns them in the webhook's payload.tracking, so the
// booking can be matched to this pipeline row whatever email the client
// types (audit #242). It is a signed "<itemId>.<exp>.<sig>" (see
// bookingTagFor), holds no client details, and is well under Calendly's
// 255-character UTM limit.
function prefillBookingUrl(bookingUrl, { firstName, lastName, email }, tag) {
  const url = new URL(bookingUrl);
  if (tag) url.searchParams.set("utm_content", tag);
  const name = [firstName, lastName]
    .map((part) => (part || "").trim())
    .filter(Boolean)
    .join(" ");
  if (name) url.searchParams.set("name", name);
  if (email) url.searchParams.set("email", email.trim());
  return url.toString();
}

function bookingTagFor(tokens, itemId) {
  const { exp, sig } = tokens.sign(itemId);
  return `${itemId}.${exp}.${sig}`;
}

// The inverse, for the Calendly webhook. Returns the item ID only for a tag
// this server signed and that has not expired; anything else is null, and
// the booking falls back to matching by email.
function itemIdFromBookingTag(tokens, tag) {
  if (!tokens || typeof tag !== "string") return null;
  const match = tag.match(/^(.+)\.(\d+)\.([0-9a-f]+)$/);
  if (!match) return null;
  const [, itemId, exp, sig] = match;
  return tokens.verify(itemId, exp, sig) === "ok" ? itemId : null;
}

function createBookingApproval({
  pipelineSync,
  calendly,
  mailer,
  alertTo,
  bookingTokens = null,
  itemLock = createItemLock(),
  now = () => new Date(),
  logger = baseLogger.child({ scope: "booking-approval" }),
}) {
  async function send(itemId, { by, buildEmail }) {
    const lead = await pipelineSync.getLeadForApproval(itemId);
    if (!lead) return { status: "not-found" };
    if (lead.bookingLinkSentAt) {
      return {
        status: "already-sent",
        lead,
        sentAt: lead.bookingLinkSentAt,
        sentBy: lead.bookingLinkSentBy,
      };
    }
    // Only a fresh request is sent a link. syncTallyMessage reuses any open
    // item for the same email, so an engaged or declined client who submits
    // the form again must not be sent "book a consultation" unreviewed.
    if (lead.stage !== "New Inquiry") return { status: "wrong-stage", lead };
    if (!lead.email.includes("@")) return { status: "no-email", lead };

    let calendlyUrl;
    try {
      calendlyUrl = await calendly.createSingleUseLink();
    } catch (err) {
      logger.error(
        { itemId, status: err.status, err: err.message },
        "booking link creation failed",
      );
      return { status: "failed", lead, stage: "calendly" };
    }

    // Calendly has already spent a single-use link by this point, so a URL
    // that will not parse is reported separately from a failed API call.
    let bookingUrl;
    try {
      bookingUrl = prefillBookingUrl(
        calendlyUrl,
        lead,
        bookingTokens ? bookingTagFor(bookingTokens, itemId) : undefined,
      );
    } catch (err) {
      logger.error({ itemId, err: err.message }, "booking link prefill failed");
      return { status: "failed", lead, stage: "prefill" };
    }

    const sent = await mailer.sendEmail(buildEmail(lead, bookingUrl));
    if (!sent || !sent.ok) {
      logger.error({ itemId }, "booking link email failed");
      return { status: "failed", lead, stage: "email" };
    }

    const sentAt = now().toISOString();
    try {
      await pipelineSync.recordBookingLinkSent(itemId, { by, at: sentAt });
    } catch (err) {
      logger.error(
        { itemId, err: err.message },
        "booking link sent but not recorded",
      );
      await mailer.sendEmail({
        to: alertTo,
        subject: `[ALERT] Booking link sent but not recorded (item ${itemId})`,
        text: [
          `A booking link was emailed for pipeline item ${itemId}, but`,
          `recording it in SharePoint failed: ${err.message}`,
          ``,
          `Set BookingLinkSentAt on that item by hand, or a later approval`,
          `will send the client a second link.`,
        ].join("\n"),
      });
    }
    logger.info({ itemId, by }, "booking link sent");
    return { status: "sent", lead, sentAt };
  }

  function sendBookingLink(itemId, options) {
    return itemLock.withItemLock(itemId, () => send(itemId, options));
  }

  return { sendBookingLink };
}

module.exports = {
  createBookingApproval,
  prefillBookingUrl,
  bookingTagFor,
  itemIdFromBookingTag,
};
