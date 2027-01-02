"use strict";

// Flow E — the stage engine
// (docs/superpowers/specs/2026-07-24-flow-e-stage-engine-design.md).
// Reacts to Client Pipeline changes surfaced by Graph change
// notifications: one delta fetch per notification batch, a Stage vs
// PreviousStage comparison to detect real transitions (and to no-op the
// self-triggered notification caused by this engine's own writes), an
// EventKey idempotency check against the Pipeline Activity list, then a
// per-stage handler. Implemented cases: `Consult Held`,
// `Fee Agreement Draft` and `Engaged (Accepted)`.

const { logger } = require("./logger");
const {
  buildIntakeInviteUrl,
  buildIntakeInviteEmail,
} = require("./intake-invite");
const { safeHttpsUrl } = require("./html");
const {
  buildFeeAgreementData,
  renderFeeAgreement,
  draftBaseName,
  buildDraftReadyEmail,
  buildMissingFieldsEmail,
  buildManualDraftEmail,
} = require("./fee-agreement");
const { DOCX_TYPE } = require("./drive-files");
const { buildFolderName } = require("./client-folders");

// An error whose handler already told Michael what to do. processItem still
// records the failure (so the next change notification retries the case)
// but skips the generic "[ALERT] Stage engine failed" email.
class NotifiedError extends Error {
  constructor(message) {
    super(message);
    this.alreadyNotified = true;
  }
}

function buildEventKey(itemId, fields) {
  return `${itemId}|${fields.Stage}|${fields.TimelineVersion ?? 0}`;
}

function clientName(item) {
  const f = item.fields;
  return (
    `${f.FirstName || ""} ${f.LastName || ""}`.trim() ||
    f.Title ||
    `item ${item.id}`
  );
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
  // Optional: { enabled, templateSingle, templateJoint, draftsFolder,
  // driveFiles }. Off unless enabled and both templates are set; Michael
  // then gets a reminder to draft by hand. Drafting only: nothing is sent
  // to the client (docs/superpowers/specs/2026-12-12-fee-agreement-drafts-design.md).
  feeAgreement = {},
  // Optional: { enabled, clientFolders }. Off unless both are set; Michael
  // then gets a reminder to make the folder by hand.
  engagement = {},
  now = () => new Date(),
}) {
  const inviteActive = Boolean(intakeInvite.enabled && intakeInvite.formUrl);
  // Optional, so a malformed value falls back to the plain sentence rather
  // than failing the whole invite.
  const ssnFormUrl = safeHttpsUrl(intakeInvite.ssnFormUrl);

  const feeDraftsActive = Boolean(
    feeAgreement.enabled &&
    feeAgreement.templateSingle &&
    feeAgreement.templateJoint &&
    feeAgreement.driveFiles,
  );
  const feeDraftsFolder = feeAgreement.draftsFolder || "Fee Agreement Drafts";
  // Last missing-fields notice per item, so an item that stays incomplete
  // does not email Michael again on every unrelated edit. In-memory: after a
  // restart he may get one repeat, which is harmless.
  const lastFeeNotice = new Map();

  // When this process sent each questionnaire, by item id. Covers a retry
  // that still sees OnboardingSent unset: the write failed, or the item was
  // read before it landed. After a restart, the activity ledger covers the
  // failed write.
  const sentInvites = new Map();

  // In-memory only: a restart falls back to a full baseline sync, which is
  // safe — the Stage/PreviousStage guard and EventKey check make
  // reprocessing old items a no-op.
  let deltaLink = null;

  // Consult Held: nothing goes to the client. The questionnaire follows the
  // signed fee agreement (Michael, 2027-01-01), as process.html says, so this
  // only tells Michael the next step.
  async function handleConsultHeld(item) {
    const f = item.fields;
    const name = clientName(item);
    const res = await mailer.sendEmail({
      to: michaelEmail,
      subject: `[Pipeline] Consult held — fee agreement next for ${name}`,
      text: [
        `Stage moved to "Consult Held" for ${name} <${f.Email || "no email"}>.`,
        ``,
        `Next step: when you have agreed the fee, set the Stage to "Fee Agreement Draft".`,
        `The questionnaire is for after they sign, when you set the Stage to "Engaged (Accepted)".`,
        ``,
        `Pipeline item: ${item.webUrl || `item ${item.id}`}`,
      ].join("\n"),
    });
    if (res && res.ok === false) {
      throw new Error(`michael notification failed: ${res.error || "unknown"}`);
    }
  }

  // Emails the client the pre-filled questionnaire link, at most once, and
  // returns the lines that tell Michael what happened. Throws if the send
  // fails, so the case retries.
  async function sendQuestionnaire(item) {
    const f = item.fields;
    const clientEmail = f.Email && f.Email.includes("@") ? f.Email : "";
    const inviteKey = `questionnaire-sent:${item.id}`;

    if (f.IntakeReceived === true) {
      return ["The client has already returned the questionnaire."];
    }
    if (f.OnboardingSent === true) {
      return [
        "OnboardingSent is already Yes on this item, so the questionnaire was not sent again.",
      ];
    }
    if (!inviteActive) {
      return [
        "Action needed (automated questionnaire send is not enabled):",
        "  1. Send the intake questionnaire.",
        "  2. Set OnboardingSent to Yes on the pipeline item.",
      ];
    }
    if (!clientEmail) {
      return [
        "Action needed: this item has no email address, so the questionnaire could not be sent. Send it manually, then set OnboardingSent to Yes.",
      ];
    }

    if (!sentInvites.has(item.id)) {
      const prior = await activityClient.findSuccessByEventKey(inviteKey);
      if (prior) {
        sentInvites.set(
          item.id,
          (prior.fields && prior.fields.EventTimestamp) || now().toISOString(),
        );
      }
    }
    if (!sentInvites.has(item.id)) {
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
      const email = buildIntakeInviteEmail({
        firstName: f.FirstName,
        intakeUrl: buildIntakeInviteUrl(intakeInvite.formUrl, client),
        ssnUrl: ssnFormUrl
          ? buildIntakeInviteUrl(ssnFormUrl, client)
          : undefined,
      });
      const res = await mailer.sendEmail({ to: clientEmail, ...email });
      if (res && res.ok === false) {
        throw new Error(
          `intake invite email failed: ${res.error || "unknown"}`,
        );
      }
      sentInvites.set(item.id, now().toISOString());
    }

    // Recorded straight after the send, before the folder step can fail.
    try {
      await sharepointClient.updatePipelineItem(item.id, {
        OnboardingSent: true,
        OnboardingSentAt: sentInvites.get(item.id),
      });
    } catch (err) {
      logger.error(
        { itemId: item.id, status: err.status, message: err.message },
        "invite sent but OnboardingSent not recorded",
      );
      try {
        await activityClient.recordActivity({
          pipelineItemId: item.id,
          eventType: "Questionnaire Sent",
          eventKey: inviteKey,
          summary: "Questionnaire sent; OnboardingSent not recorded",
          outcome: "Success",
        });
      } catch (ledgerErr) {
        logger.error(
          { itemId: item.id, status: ledgerErr.status },
          "questionnaire send not recorded in the ledger either",
        );
      }
      return [
        "The intake questionnaire link was emailed to the client automatically.",
        `Recording the send failed (${err.status || "no status"}): set OnboardingSent to Yes on the item by hand, or the questionnaire could be sent again.`,
      ];
    }
    return [
      "The intake questionnaire link was emailed to the client automatically.",
    ];
  }

  // Fee Agreement Draft (docs/superpowers/specs/2026-12-12-fee-agreement-drafts-design.md):
  // Michael moving the item here asks for a draft. The template is filled
  // from the item, saved as Word and PDF in the drafts folder, and Michael is
  // emailed the links with a review checklist. Nothing goes to the client:
  // he reviews the draft and sends it from Clio himself.
  async function handleFeeAgreementDraft(item) {
    const f = item.fields;
    const name = clientName(item);
    const pipelineUrl = item.webUrl;

    async function tellMichael(email, what) {
      const res = await mailer.sendEmail({ to: michaelEmail, ...email });
      if (res && res.ok === false) {
        throw new Error(`${what} email failed: ${res.error || "unknown"}`);
      }
    }

    if (!feeDraftsActive) {
      await tellMichael(
        buildManualDraftEmail({ name, pipelineUrl }),
        "manual fee agreement",
      );
      return;
    }

    const today = now();
    const built = buildFeeAgreementData(f, { now: today });
    if (!built.ok) {
      // Not processed yet: leaving PreviousStage behind means the next save
      // of this item (Michael filling in the field) runs the case again.
      const noticeKey = built.problems.join("|");
      if (lastFeeNotice.get(item.id) !== noticeKey) {
        await tellMichael(
          buildMissingFieldsEmail({
            name,
            problems: built.problems,
            pipelineUrl,
          }),
          "fee agreement missing-fields",
        );
        lastFeeNotice.set(item.id, noticeKey);
      }
      throw new NotifiedError(
        `fee agreement not drafted: ${built.problems.length} missing or invalid field(s)`,
      );
    }
    lastFeeNotice.delete(item.id);

    const { driveFiles } = feeAgreement;
    const templatePath = built.data.joint
      ? feeAgreement.templateJoint
      : feeAgreement.templateSingle;
    const template = await driveFiles.downloadByPath(templatePath);
    // A template error is a problem with the template, not this client:
    // it fails the case with the reason, which reaches Michael in the alert.
    const docx = renderFeeAgreement(template, built.data);

    const base = `${feeDraftsFolder}/${draftBaseName(f, today)}`;
    const docxItem = await driveFiles.uploadByPath(
      `${base}.docx`,
      docx,
      DOCX_TYPE,
    );

    // The PDF is a convenience copy. If Graph cannot convert it, Michael
    // still gets the Word draft and is told to save it as PDF himself.
    let pdfItem = null;
    try {
      const pdf = await driveFiles.convertToPdf(docxItem.id);
      pdfItem = await driveFiles.uploadByPath(
        `${base}.pdf`,
        pdf,
        "application/pdf",
      );
    } catch (err) {
      logger.warn(
        { scope: "fee-agreement", itemId: item.id, status: err.status },
        "PDF copy failed; Word draft saved",
      );
    }

    await tellMichael(
      buildDraftReadyEmail({
        name,
        data: built.data,
        warnings: built.warnings,
        docxUrl: docxItem.webUrl,
        pdfUrl: pdfItem && pdfItem.webUrl,
        pdfFailed: !pdfItem,
        pipelineUrl,
      }),
      "fee agreement draft",
    );
  }

  // Engaged (Accepted) (docs/client-pipeline.md §4.5): email the client the
  // questionnaire, make their folder in the Clients library, write its link
  // to ClientFolderURL and email Michael. The §6 engagement gate is not
  // enforced: its conditions wait on Michael's decisions [D7, D8], and moving
  // the stage is his act.
  // Timelines, Matter Tasks and the welcome email wait on the playbooks and
  // approved copy (§4.3, §4.4, [D17]).
  async function handleEngaged(item) {
    const f = item.fields;
    const name = clientName(item);
    const pipelineUrl = item.webUrl || `item ${item.id}`;
    const questionnaireLines = await sendQuestionnaire(item);

    async function tellMichael(subject, lines) {
      const res = await mailer.sendEmail({
        to: michaelEmail,
        subject,
        text: [
          ...lines,
          "",
          ...questionnaireLines,
          "",
          `Pipeline item: ${pipelineUrl}`,
        ].join("\n"),
      });
      if (res && res.ok === false) {
        throw new Error(`engagement email failed: ${res.error || "unknown"}`);
      }
    }

    if (!(engagement.enabled && engagement.clientFolders)) {
      await tellMichael(
        `[Pipeline] Engaged — make the client folder for ${name}`,
        [
          `Stage moved to "Engaged (Accepted)" for ${name}.`,
          "",
          "Action needed (automatic client folders are not enabled):",
          '  1. Copy Clients/_Template to a folder named "MatterID - LastName".',
          "  2. Paste its link into ClientFolderURL on the pipeline item.",
        ],
      );
      return;
    }

    if (f.ClientFolderURL) {
      await tellMichael(`[Pipeline] Engaged — ${name}`, [
        `Stage moved to "Engaged (Accepted)" for ${name}.`,
        "",
        `The item already has a client folder, so no new one was made: ${f.ClientFolderURL}`,
      ]);
      return;
    }

    const folderName = buildFolderName({
      matterId: f.MatterID,
      lastName: f.LastName,
    });
    if (!folderName) {
      // Not processed: the next save of the item (Michael filling in
      // MatterID) runs the case again.
      if (lastEngagedNotice.get(item.id) !== "no-matter-id") {
        await tellMichael(`[Pipeline] Engaged — set MatterID for ${name}`, [
          `Stage moved to "Engaged (Accepted)" for ${name}, but the item has no MatterID, so the client folder was not made.`,
          "",
          "Set MatterID on the item and save it; the folder is made then. When the matter is created in Clio, the Clio sync fills MatterID in with Clio's matter number.",
        ]);
        lastEngagedNotice.set(item.id, "no-matter-id");
      }
      throw new NotifiedError("client folder not made: MatterID is empty");
    }
    lastEngagedNotice.delete(item.id);

    const folder =
      await engagement.clientFolders.ensureClientFolder(folderName);
    await sharepointClient.updatePipelineItem(item.id, {
      ClientFolderURL: folder.webUrl,
    });
    await tellMichael(`[Pipeline] Engaged — client folder ready for ${name}`, [
      `Stage moved to "Engaged (Accepted)" for ${name}.`,
      "",
      folder.created
        ? `The client folder "${folder.name}" was made in Clients, with ${folder.subfolders.length} subfolders from _Template:`
        : `The client folder "${folder.name}" was already in Clients, so it was reused and its subfolders checked:`,
      `  ${folder.webUrl}`,
      "",
      "Its link is in ClientFolderURL on the item.",
    ]);
  }
  const lastEngagedNotice = new Map();

  // Later phases add cases here (Fee Agreement Sent, Signing Scheduled,
  // Signed & Paid, Declined / Not a Fit).
  const CASE_HANDLERS = {
    "Consult Held": handleConsultHeld,
    "Fee Agreement Draft": handleFeeAgreementDraft,
    "Engaged (Accepted)": handleEngaged,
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
        // The handler already emailed Michael what to fix.
        if (!err.alreadyNotified) {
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
        }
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
