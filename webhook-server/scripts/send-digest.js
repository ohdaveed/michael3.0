"use strict";

// Operator CLI for the weekday morning digest (lib/daily-digest.js).
// Defaults to --dry-run (prints counts and plain-text email to stdout without
// sending or recording). Pass --send to email MICHAEL_EMAIL, and optionally
// --record to also write the digest:YYYY-MM-DD dedupe row in Pipeline Activity.
//
// Usage:
//   node scripts/send-digest.js [--dry-run]
//   node scripts/send-digest.js --send [--record]

const { createGraphClient } = require("../lib/graph-client");
const { createSharepointClient } = require("../lib/sharepoint");
const { createPipelineActivityClient } = require("../lib/pipeline-activity");
const { createMailer } = require("../lib/mailer");
const {
  createApprovalTokens,
  buildApprovalUrl,
  buildDeclineUrl,
} = require("../lib/approval-token");
const { createDailyDigest } = require("../lib/daily-digest");

const args = new Set(process.argv.slice(2));
const shouldSend = args.has("--send");
const shouldRecord = args.has("--record");

const fromMailbox = process.env.MICHAEL_EMAIL || "michael@lehr-law.com";
const timeZone = process.env.DAILY_DIGEST_TIMEZONE || "America/Los_Angeles";
const sendTime = process.env.DAILY_DIGEST_TIME || "07:30";
const sendWhenEmpty = process.env.DAILY_DIGEST_SEND_WHEN_EMPTY !== "false";

const signingSecret = (process.env.APPROVAL_SIGNING_SECRET || "").trim();
const publicBaseUrl = (process.env.PUBLIC_BASE_URL || "").trim();
const canSign = Boolean(signingSecret && publicBaseUrl);

const approveTokens = canSign
  ? createApprovalTokens({ secret: signingSecret, action: "approve" })
  : null;
const declineTokens = canSign
  ? createApprovalTokens({ secret: signingSecret, action: "decline" })
  : null;

const graphClient = createGraphClient();
const digest = createDailyDigest({
  sharepointClient: createSharepointClient({ graphClient }),
  activityClient: createPipelineActivityClient({ graphClient }),
  mailer: createMailer({ fromMailbox }),
  to: fromMailbox,
  timeZone,
  sendTime,
  sendWhenEmpty,
  buildApproveUrl:
    approveTokens &&
    process.env.CALENDLY_API_TOKEN &&
    process.env.CALENDLY_EVENT_TYPE_URI
      ? (id) => buildApprovalUrl(publicBaseUrl, id, approveTokens.sign(id))
      : null,
  buildDeclineUrl:
    declineTokens && process.env.DECLINE_ENABLED === "true"
      ? (id) => buildDeclineUrl(publicBaseUrl, id, declineTokens.sign(id))
      : null,
});

async function main() {
  if (!shouldSend) {
    const out = await digest.generate();
    console.log(`Date: ${out.dateKey} (${out.dateLabel})`);
    console.log(`Subject: ${out.email.subject}`);
    console.log(`Counts: ${JSON.stringify(out.summary.counts)}`);
    console.log("---");
    console.log(out.email.text);
    return;
  }

  const res = await digest.runOnce({ force: true, record: shouldRecord });
  console.log(`Result: ${JSON.stringify(res)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
