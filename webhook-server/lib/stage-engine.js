"use strict";

// Flow E — the stage engine
// (docs/superpowers/specs/2026-07-24-flow-e-stage-engine-design.md).
// Reacts to Client Pipeline changes surfaced by Graph change
// notifications: one delta fetch per notification batch, a Stage vs
// PreviousStage comparison to detect real transitions (and to no-op the
// self-triggered notification caused by this engine's own writes), an
// EventKey idempotency check against the Pipeline Activity list, then a
// per-stage handler. Phase 1 implements only the `Consult Held` case.

const { logger } = require("./logger");
const {
  buildIntakeInviteUrl,
  buildIntakeInviteEmail,
} = require("./intake-invite");
const { safeHttpsUrl } = require("./html");

function buildEventKey(itemId, fields) {
  return `${itemId}|${fields.Stage}|${fields.TimelineVersion ?? 0}`;
}

function createStageEngine({
  sharepointClient,
  activityClient,
  itemLock,
  mailer,
  michaelEmail,
  // Optional: { enabled, formUrl }. Off unless both are set, so the draft
  // client copy never goes out until Michael approves it.
  intakeInvite = {},
}) {
  const inviteActive = Boolean(intakeInvite.enabled && intakeInvite.formUrl);
  // Optional, so a malformed value falls back to the plain sentence rather
  // than failing the whole invite.
  const ssnFormUrl = safeHttpsUrl(intakeInvite.ssnFormUrl);

  // In-memory only: a restart falls back to a full baseline sync, which is
  // safe — the Stage/PreviousStage guard and EventKey check make
  // reprocessing old items a no-op.
  let deltaLink = null;

  // Consult Held (spec §4): Michael moving the item to this stage is the
  // approval to ask for the questionnaire. When the invite is enabled the
  // client is emailed a pre-filled link to the Jotform questionnaire;
  // otherwise Michael gets a manual reminder (the original stub). The
  // filing-destination question in the spec is unaffected: responses land
  // in Jotform (and Clio), not the not-yet-created client folder.
  async function handleConsultHeld(item) {
    const f = item.fields;
    const name =
      `${f.FirstName || ""} ${f.LastName || ""}`.trim() ||
      f.Title ||
      `item ${item.id}`;
    const clientEmail = f.Email && f.Email.includes("@") ? f.Email : "";
    // OnboardingSent is the record that this row's client already has the
    // questionnaire, so a retry after a later failure never sends it twice.
    const alreadySent = f.OnboardingSent === true;
    const sendInvite = inviteActive && Boolean(clientEmail) && !alreadySent;
    let flagError = null;

    if (sendInvite) {
      const client = {
        firstName: f.FirstName,
        lastName: f.LastName,
        email: clientEmail,
        phone: f.Phone,
        // Signed, not the bare ID: this value is in the client's hands and
        // SharePoint item IDs are sequential, so an editable one could mark
        // another client's row as having received intake. Without configured
        // tokens the field is omitted, and the receipt webhook then has no way
        // to identify a row at all: there is no fallback to email, so the
        // submission reaches Michael as a manual entry.
        leadToken: intakeInvite.tokens
          ? intakeInvite.tokens.format(item.id)
          : undefined,
      };
      const intakeUrl = buildIntakeInviteUrl(intakeInvite.formUrl, client);
      const ssnUrl = ssnFormUrl
        ? buildIntakeInviteUrl(ssnFormUrl, client)
        : undefined;
      const { subject, text, html } = buildIntakeInviteEmail({
        firstName: f.FirstName,
        intakeUrl,
        ssnUrl,
      });
      const inviteRes = await mailer.sendEmail({
        to: clientEmail,
        subject,
        text,
        html,
      });
      if (inviteRes && inviteRes.ok === false) {
        throw new Error(
          `intake invite email failed: ${inviteRes.error || "unknown"}`,
        );
      }
      // Recorded straight after the send, before anything else can fail,
      // so that a retry sees it and skips the send.
      try {
        await sharepointClient.updatePipelineItem(item.id, {
          OnboardingSent: true,
          OnboardingSentAt: new Date().toISOString(),
        });
      } catch (err) {
        flagError = err;
        logger.error(
          { itemId: item.id, status: err.status, message: err.message },
          "invite sent but OnboardingSent not recorded",
        );
      }
    }

    let michaelRes;
    try {
      michaelRes = await mailer.sendEmail({
        to: michaelEmail,
        subject: sendInvite
          ? `[Pipeline] Consult held — intake questionnaire sent to ${name}`
          : alreadySent
            ? `[Pipeline] Consult held — intake questionnaire already sent to ${name}`
            : `[Pipeline] Consult held — send intake questionnaire to ${name}`,
        text: [
          `Stage moved to "Consult Held" for ${name} <${f.Email || "no email"}>.`,
          ``,
          sendInvite
            ? `The intake questionnaire link was emailed to the client automatically.`
            : alreadySent
              ? `OnboardingSent is already Yes on this item, so the questionnaire was not sent again.`
              : inviteActive
                ? `Action needed: this item has no email address, so the questionnaire could not be sent. Send it manually, then set OnboardingSent to Yes.`
                : `Action needed (automated questionnaire send is not enabled):\n  1. Send the intake questionnaire.\n  2. Set OnboardingSent to Yes on the pipeline item.`,
          ...(flagError
            ? [
                ``,
                `Recording the send failed (${flagError.status || "no status"}): set OnboardingSent to Yes on the item by hand, or the questionnaire could be sent again.`,
              ]
            : []),
          ``,
          `Pipeline item: ${item.webUrl || `item ${item.id}`}`,
        ].join("\n"),
      });
    } catch (err) {
      michaelRes = { ok: false, error: err.message };
    }
    if (michaelRes && michaelRes.ok === false) {
      // Once the client has the questionnaire, failing the case would only
      // make the next run repeat it. Michael's note is then lost, so log it.
      if (sendInvite) {
        logger.warn(
          { itemId: item.id, error: michaelRes.error },
          "invite sent; Michael's notification failed",
        );
        return;
      }
      throw new Error(
        `michael notification failed: ${michaelRes.error || "unknown"}`,
      );
    }
  }

  // Later phases add cases here (Fee Agreement Sent, Engaged (Accepted),
  // Signing Scheduled, Signed & Paid, Declined / Not a Fit).
  const CASE_HANDLERS = {
    "Consult Held": handleConsultHeld,
  };

  async function processItem(item) {
    const fields = item.fields || {};
    // Self-update guard: equal means either nothing changed or this
    // engine's own last write already advanced PreviousStage (spec §2.1).
    if (!fields.Stage || fields.Stage === fields.PreviousStage) {
      return { action: "skip", itemId: item.id };
    }
    const handler = CASE_HANDLERS[fields.Stage];
    if (!handler) {
      return { action: "unhandled", itemId: item.id, stage: fields.Stage };
    }
    const eventKey = buildEventKey(item.id, fields);
    if (await activityClient.findSuccessByEventKey(eventKey)) {
      // Already processed, but if PreviousStage wasn't advanced due to an
      // updatePipelineItem failure, re-attempt the advance to self-heal.
      await sharepointClient.updatePipelineItem(item.id, {
        PreviousStage: fields.Stage,
        StageChangedAt: new Date().toISOString(),
      });
      return { action: "no-op-duplicate", itemId: item.id, eventKey };
    }
    try {
      await handler(item);
    } catch (err) {
      // A partial failure must not write the Success record — the next
      // notification for this item retries the whole case.
      await activityClient.recordActivity({
        pipelineItemId: item.id,
        eventType: `stage:${fields.Stage}`,
        eventKey,
        summary: `Stage "${fields.Stage}" processing failed`,
        outcome: "Failed",
        errorDetails: String(err.message || err),
      });
      try {
        await mailer.sendEmail({
          to: michaelEmail,
          subject: `[ALERT] Stage engine failed — ${fields.Stage} (item ${item.id})`,
          text: [
            `Processing the "${fields.Stage}" stage failed for pipeline item ${item.id}.`,
            ``,
            `Error: ${String(err.message || err)}`,
            ``,
            `Check Railway logs. The transition will retry on the next change`,
            `notification for this item.`,
          ].join("\n"),
        });
      } catch {
        // Alert email send failed; don't compound the error. The Failed
        // activity record was written; manual inspection is needed.
      }
      return {
        action: "failed",
        itemId: item.id,
        eventKey,
        error: err.message,
      };
    }
    await activityClient.recordActivity({
      pipelineItemId: item.id,
      eventType: `stage:${fields.Stage}`,
      eventKey,
      summary: `Stage "${fields.Stage}" processed`,
      outcome: "Success",
    });
    // Last step: advance PreviousStage so the self-triggered notification
    // from this write sees Stage === PreviousStage and no-ops.
    await sharepointClient.updatePipelineItem(item.id, {
      PreviousStage: fields.Stage,
      StageChangedAt: new Date().toISOString(),
    });
    return { action: "processed", itemId: item.id, eventKey };
  }

  // Entry point for the webhook handler: one delta fetch per notification
  // batch (notifications carry no data), then per-item processing behind
  // the per-item lock.
  async function processNotifications() {
    let result = await sharepointClient.fetchListDelta(deltaLink);
    if (result.reset) {
      deltaLink = null;
      result = await sharepointClient.fetchListDelta(null);
    }
    deltaLink = result.deltaLink;
    const outcomes = [];
    for (const item of result.items) {
      try {
        outcomes.push(
          await itemLock.withItemLock(item.id, () => processItem(item)),
        );
      } catch (err) {
        const errorMsg = String(err.message || err);
        logger.error(
          { scope: "stage-engine", itemId: item.id, err: errorMsg },
          "item failed",
        );
        outcomes.push({
          action: "error",
          itemId: item.id,
          error: errorMsg,
        });
      }
    }
    return outcomes;
  }

  return { processNotifications, processItem };
}

module.exports = { createStageEngine, buildEventKey };
