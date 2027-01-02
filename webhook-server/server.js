// Lehr Law — Webhook Server
// Receives Tally contact form submissions, Calendly booking events, Website
// Assistant chat leads, and Microsoft Graph change notifications: validates
// payloads, emails Michael, forwards chat leads to Clio Grow, optionally
// forwards webhooks to a downstream URL, and syncs prospective-matter data
// into the SharePoint Client Pipeline list via Microsoft Graph.
//
// Deploy to Railway (railway.app) — see README.md for full setup.

"use strict";

const crypto = require("crypto");
const express = require("express");
const rateLimit = require("express-rate-limit");
const { logger } = require("./lib/logger");
const { escapeHtml, safeHttpsUrl, singleLine } = require("./lib/html");
const {
  parseCalendlyWebhook,
  parseGraphNotification,
  parseClioEvent,
  parseClioHandshake,
  parseChatLead,
  parseJotformWebhook,
} = require("./lib/schemas");
const {
  normalizeJotformSubmission,
  normalizeIntakeSubmission,
  formIdFromUrl,
} = require("./lib/jotform");
const { createIntakeTokens } = require("./lib/intake-token");
const { createIntakeReceipt } = require("./lib/intake-receipt");
const { createClioGrowClient } = require("./lib/clio-grow");
const { createClioApi } = require("./lib/clio-api");
const { createClioWebhooks } = require("./lib/clio-webhooks");
const { createClioPaymentSync } = require("./lib/clio-payment-sync");
const {
  signState: signClioState,
  verifyState: verifyClioState,
  buildAuthorizeUrl: buildClioAuthorizeUrl,
  exchangeCode: exchangeClioCode,
} = require("./lib/clio-oauth");
const productContract = require("./product-contract.json");
const { createGraphClient } = require("./lib/graph-client");
const { createSharepointClient } = require("./lib/sharepoint");
const { createPipelineSync } = require("./lib/pipeline-sync");
const { createMailer } = require("./lib/mailer");
const { buildLeadAckEmail } = require("./lib/lead-ack");
const { createPipelineActivityClient } = require("./lib/pipeline-activity");
const { createSubscriptionsClient } = require("./lib/subscriptions");
const { createStageEngine } = require("./lib/stage-engine");
const { createDriveFiles } = require("./lib/drive-files");
const { createClientFolders } = require("./lib/client-folders");
const feeAgreementPage = require("./lib/fee-agreement-page");
const {
  buildFeeAgreementData,
  renderFeeAgreement,
  draftBaseName,
  FeeTemplateError,
} = require("./lib/fee-agreement");
const { createItemLock } = require("./lib/pipeline-item-lock");
const {
  createApprovalTokens,
  buildApprovalUrl,
  buildDeclineUrl,
} = require("./lib/approval-token");
const { createCalendlyClient } = require("./lib/calendly-api");
const {
  createBookingApproval,
  itemIdFromBookingTag,
} = require("./lib/booking-approval");
const { createLeadDecline, declineBlocker } = require("./lib/lead-decline");
const { createDailyDigest } = require("./lib/daily-digest");
const { createClientNudges } = require("./lib/client-nudges");
const { buildBookingInviteEmail } = require("./lib/booking-invite");
const { verifyPublicBaseUrl } = require("./lib/public-base-url");
const { reportEnvUrls } = require("./lib/env-urls");
const {
  renderClioTokenPage,
  renderConfirmPage,
  renderDeclineConfirmPage,
  renderResultPage,
  buildApprovalNotice,
} = require("./lib/approval-pages");

// ---------------------------------------------------------------------------
// Config — all values come from environment variables (set in Railway)
// ---------------------------------------------------------------------------
const PORT = process.env.PORT || 3000;
const MICHAEL_EMAIL = process.env.MICHAEL_EMAIL || "michael@lehr-law.com";
const CALENDLY_SIGNING_KEY = process.env.CALENDLY_WEBHOOK_SIGNING_KEY || "";
// Optional: POST a structured JSON summary to a second destination
// (Power Automate HTTP trigger, Relay.app, Zapier catch-hook, etc.)
const DOWNSTREAM_URL = process.env.DOWNSTREAM_URL || "";
// Jotform consultation request form. Jotform cannot sign its webhooks, so the
// webhook URL carries ?token=<JOTFORM_WEBHOOK_SECRET>; the route rejects
// everything (401) while the secret is unset.
const JOTFORM_FORM_ID = process.env.JOTFORM_FORM_ID || "261987912769074";
const JOTFORM_WEBHOOK_SECRET = (
  process.env.JOTFORM_WEBHOOK_SECRET || ""
).trim();
// Client-facing acknowledgment email (client-pipeline.md Flow D step 5).
// Off by default: the template copy needs Michael's approval [D17] before
// it goes in front of leads — set LEAD_ACK_ENABLED=true in Railway once
// approved.
const LEAD_ACK_ENABLED = process.env.LEAD_ACK_ENABLED === "true";
// Off by default: until Michael decides how a preliminary conflict check fits
// before a consultation (docs/client-pipeline.md §6), trust-package requests
// wait for his Approve click like every other request.
const AUTO_APPROVE_ENABLED = process.env.AUTO_APPROVE_ENABLED === "true";
// Client-facing intake questionnaire invitation, sent on "Engaged (Accepted)".
// Off by default: the email copy needs Michael's approval first. Both vars
// are required; INTAKE_FORM_URL is the Jotform questionnaire link.
const INTAKE_INVITE_ENABLED = process.env.INTAKE_INVITE_ENABLED === "true";
const INTAKE_FORM_URL = process.env.INTAKE_FORM_URL || "";
// Questionnaire receipt webhook. Its URL carries ?token=<this>, and it also
// derives the key that signs the hidden lead_id (lib/intake-token.js), so no
// separate signing variable is needed. Unset leaves the route unregistered
// and the lead_id field omitted, as does an unset INTAKE_FORM_URL, which the
// route's form id comes from. Set it no later than INTAKE_INVITE_ENABLED:
// an invite sent before it exists carries no lead_id, so its submission
// becomes a manual entry.
const JOTFORM_INTAKE_WEBHOOK_SECRET = (
  process.env.JOTFORM_INTAKE_WEBHOOK_SECRET || ""
).trim();
const INTAKE_TOKENS = JOTFORM_INTAKE_WEBHOOK_SECRET
  ? createIntakeTokens({ secret: JOTFORM_INTAKE_WEBHOOK_SECRET })
  : null;
// Optional: the encrypted Jotform for Social Security numbers. When set, the
// invite links it, pre-filled like the questionnaire link.
const INTAKE_SSN_FORM_URL = process.env.INTAKE_SSN_FORM_URL || "";
// Fee agreement drafts, on "Fee Agreement Draft". Off by default: the
// templates are Michael's legal text and must be approved and stored in
// SharePoint first. Both template paths are required; they are paths in the
// Lehr Law Practice site's default document library. Drafting only: the
// client is never emailed (docs/superpowers/specs/2026-12-12-fee-agreement-drafts-design.md).
const FEE_AGREEMENT_DRAFTS_ENABLED =
  process.env.FEE_AGREEMENT_DRAFTS_ENABLED === "true";
const FEE_AGREEMENT_TEMPLATE_SINGLE = (
  process.env.FEE_AGREEMENT_TEMPLATE_SINGLE || ""
).trim();
const FEE_AGREEMENT_TEMPLATE_JOINT = (
  process.env.FEE_AGREEMENT_TEMPLATE_JOINT || ""
).trim();
const FEE_AGREEMENT_DRAFTS_FOLDER = (
  process.env.FEE_AGREEMENT_DRAFTS_FOLDER || "Fee Agreement Drafts"
).trim();
// Client folders, on "Engaged (Accepted)": one folder per matter in the
// Clients library, with _Template's numbered subfolders, linked from
// ClientFolderURL. Off by default; Michael is reminded to make it by hand.
const CLIENT_FOLDERS_ENABLED = process.env.CLIENT_FOLDERS_ENABLED === "true";
// The /fee-agreement form, behind HTTP Basic Auth. Off unless both are set,
// the password is at least 16 characters, and both template paths are set.
// Independent of FEE_AGREEMENT_DRAFTS_ENABLED: the form works without the
// pipeline stage.
const FEE_AGREEMENT_PAGE_USER = (
  process.env.FEE_AGREEMENT_PAGE_USER || ""
).trim();
const FEE_AGREEMENT_PAGE_PASSWORD =
  process.env.FEE_AGREEMENT_PAGE_PASSWORD || "";
// Flow E — Graph change notifications on the Client Pipeline list.
// Both must be set for the subscription bootstrap to run; the webhook
// route itself rejects everything (401) while the clientState is unset.
const GRAPH_CLIENT_STATE = process.env.GRAPH_SUBSCRIPTION_CLIENT_STATE || "";
const GRAPH_NOTIFICATION_URL = process.env.GRAPH_NOTIFICATION_URL || "";
// Website Assistant (POST /api/chat-lead) & Tally -> Clio Grow
const CLIO_GROW_INBOX_TOKEN = (process.env.CLIO_GROW_INBOX_TOKEN || "").trim();
const CHAT_ALLOWED_ORIGINS =
  (process.env.CHAT_ALLOWED_ORIGINS || "").trim() || "https://www.lehr-law.com";
const CHAT_SHAREPOINT_SYNC = process.env.CHAT_SHAREPOINT_SYNC !== "false";
// One-click approval (docs/superpowers/specs/2026-12-07-one-click-approval-design.md).
// Off unless all four are set.
const CALENDLY_API_TOKEN = (process.env.CALENDLY_API_TOKEN || "").trim();
const CALENDLY_EVENT_TYPE_URI = (
  process.env.CALENDLY_EVENT_TYPE_URI || ""
).trim();
const APPROVAL_SIGNING_SECRET = (
  process.env.APPROVAL_SIGNING_SECRET || ""
).trim();
const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || "").trim();
const APPROVALS_CONFIGURED = Boolean(
  CALENDLY_API_TOKEN &&
  CALENDLY_EVENT_TYPE_URI &&
  APPROVAL_SIGNING_SECRET &&
  PUBLIC_BASE_URL,
);
// Clio Manage payment sync (docs/client-pipeline.md §9). Off until the app's
// two keys, the refresh token and PUBLIC_BASE_URL are all set. With the keys
// but no refresh token, the one-time authorize page at /oauth/clio/start is on
// instead, so Michael can mint the token; it switches off once it is set.
const CLIO_CLIENT_ID = (process.env.CLIO_CLIENT_ID || "").trim();
const CLIO_CLIENT_SECRET = (process.env.CLIO_CLIENT_SECRET || "").trim();
const CLIO_REFRESH_TOKEN = (process.env.CLIO_REFRESH_TOKEN || "").trim();
const CLIO_BASE_URL = PUBLIC_BASE_URL.replace(/\/+$/, "");
const CLIO_CONFIGURED = Boolean(
  CLIO_CLIENT_ID && CLIO_CLIENT_SECRET && CLIO_REFRESH_TOKEN && CLIO_BASE_URL,
);
const CLIO_SETUP_MODE = Boolean(
  CLIO_CLIENT_ID && CLIO_CLIENT_SECRET && !CLIO_REFRESH_TOKEN && CLIO_BASE_URL,
);
const SHAREPOINT_ACTIVITY_LIST_ID = (
  process.env.SHAREPOINT_ACTIVITY_LIST_ID || ""
).trim();
// One-click decline & weekday morning digest
// (docs/superpowers/specs/2026-12-07-daily-digest-and-decline-design.md).
const DECLINE_ENABLED = process.env.DECLINE_ENABLED === "true";
const DECLINE_EMAIL_ENABLED = process.env.DECLINE_EMAIL_ENABLED === "true";
const DECLINES_CONFIGURED = Boolean(
  DECLINE_ENABLED && APPROVAL_SIGNING_SECRET && PUBLIC_BASE_URL,
);
const DAILY_DIGEST_ENABLED = process.env.DAILY_DIGEST_ENABLED === "true";
const DAILY_DIGEST_TIME = (process.env.DAILY_DIGEST_TIME || "07:30").trim();
const DAILY_DIGEST_TIMEZONE = (
  process.env.DAILY_DIGEST_TIMEZONE || "America/Los_Angeles"
).trim();
const DAILY_DIGEST_SEND_WHEN_EMPTY =
  process.env.DAILY_DIGEST_SEND_WHEN_EMPTY !== "false";
// Flow G client reminders (lib/client-nudges.js). Off by default: the copy is
// DRAFT pending Michael's approval [D17]. Needs SHAREPOINT_ACTIVITY_LIST_ID,
// which is its send-once record; each kind also needs its own link source.
const CLIENT_NUDGES_ENABLED = process.env.CLIENT_NUDGES_ENABLED === "true";
const CLIENT_NUDGES_TIME = (process.env.CLIENT_NUDGES_TIME || "10:00").trim();

const SERVICE_LABELS = new Map(
  productContract.products.map((p) => [p.code, p.label]),
);

function parseAllowedOrigins(value) {
  if (Array.isArray(value)) {
    return value.map((s) => String(s).trim()).filter(Boolean);
  }
  return String(value || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

// ---------------------------------------------------------------------------
// Downstream forwarding (optional)
// ---------------------------------------------------------------------------
async function forwardDownstream(payload) {
  if (!DOWNSTREAM_URL) return;
  try {
    const res = await fetch(DOWNSTREAM_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    // fetch resolves for 4xx/5xx, so status has to be checked explicitly —
    // otherwise a rejected forward is logged as a delivered one.
    if (res.ok) {
      logger.info({ scope: "downstream", status: res.status }, "forwarded");
    } else {
      logger.error(
        { scope: "downstream", status: res.status },
        "forward rejected by downstream",
      );
    }
  } catch (err) {
    logger.error({ scope: "downstream", err: err.message }, "forward failed");
  }
}

// ---------------------------------------------------------------------------
// SharePoint pipeline sync — failures here must never fail the webhook
// response (Tally/Calendly both retry on non-2xx). Always catch, log, and
// alert Michael by email; the row can be reconciled manually. Michael's
// existing notification email has already been sent by this point, so no
// data is lost on a sync failure.
// ---------------------------------------------------------------------------
// Requests whose only service is this one get their booking link without
// waiting for Michael. Looked up by code so a label edit can't silently
// disable or widen the rule.
const AUTO_APPROVE_LABEL = productContract.products.find(
  (p) => p.code === "TRUST_PACKAGE",
).label;

// Signs the pipeline-row tag carried in each single-use booking link's
// utm_content (lib/booking-approval.js), so a booking under a different
// email still lands on the lead's own row. Its own action keeps these tokens
// from ever passing as approve or decline links. A year outlives any
// sensible gap between approval and a (re)booking; an expired tag only
// falls back to matching by email.
function buildDefaultBookingTokens() {
  if (!APPROVAL_SIGNING_SECRET) return null;
  return createApprovalTokens({
    secret: APPROVAL_SIGNING_SECRET,
    action: "booking",
    ttlSeconds: 365 * 24 * 3600,
  });
}

function buildDefaultApproval(
  pipelineSync,
  mailer,
  itemLock = createItemLock(),
  bookingTokens = null,
) {
  if (!APPROVALS_CONFIGURED) return null;
  return {
    tokens: createApprovalTokens({ secret: APPROVAL_SIGNING_SECRET }),
    baseUrl: PUBLIC_BASE_URL,
    bookingApproval: createBookingApproval({
      pipelineSync,
      calendly: createCalendlyClient({
        token: CALENDLY_API_TOKEN,
        eventTypeUri: CALENDLY_EVENT_TYPE_URI,
      }),
      mailer,
      alertTo: MICHAEL_EMAIL,
      itemLock,
      bookingTokens,
    }),
  };
}

function buildDefaultDecline(
  pipelineSync,
  mailer,
  itemLock = createItemLock(),
) {
  if (!DECLINES_CONFIGURED) return null;
  return {
    tokens: createApprovalTokens({
      secret: APPROVAL_SIGNING_SECRET,
      action: "decline",
    }),
    baseUrl: PUBLIC_BASE_URL,
    emailEnabled: DECLINE_EMAIL_ENABLED,
    leadDecline: createLeadDecline({
      pipelineSync,
      mailer,
      alertTo: MICHAEL_EMAIL,
      activityClient: SHAREPOINT_ACTIVITY_LIST_ID
        ? createPipelineActivityClient()
        : null,
      emailEnabled: DECLINE_EMAIL_ENABLED,
      itemLock,
    }),
  };
}

function buildDefaultPipelineSync() {
  const graphClient = createGraphClient();
  const sharepointClient = createSharepointClient({ graphClient });
  return createPipelineSync({ sharepointClient });
}

// Mail is sent via Microsoft Graph (/users/{mailbox}/sendMail) rather than
// SMTP AUTH — this tenant's Security Defaults blocks Basic Auth for SMTP
// outright, and Graph's app-only OAuth2 flow isn't subject to that policy.
// Uses the same Graph app registration as the SharePoint sync (Mail.Send
// application permission).
function buildDefaultMailer() {
  return createMailer({ fromMailbox: MICHAEL_EMAIL });
}

function buildDefaultClioGrowClient() {
  return createClioGrowClient({ inboxToken: CLIO_GROW_INBOX_TOKEN });
}

function buildDefaultClio(mailer, itemLock) {
  if (!CLIO_CONFIGURED) return null;
  const api = createClioApi({
    clientId: CLIO_CLIENT_ID,
    clientSecret: CLIO_CLIENT_SECRET,
    refreshToken: CLIO_REFRESH_TOKEN,
  });
  return {
    webhooks: createClioWebhooks({
      api,
      url: `${CLIO_BASE_URL}/webhooks/clio`,
      log: logger.child({ scope: "clio-webhooks" }),
    }),
    paymentSync: createClioPaymentSync({
      api,
      sharepointClient: createSharepointClient({
        graphClient: createGraphClient(),
      }),
      mailer,
      michaelEmail: MICHAEL_EMAIL,
      itemLock,
      log: logger.child({ scope: "clio" }),
    }),
  };
}

function buildDefaultClioOAuth() {
  if (!CLIO_SETUP_MODE) return null;
  return {
    clientId: CLIO_CLIENT_ID,
    clientSecret: CLIO_CLIENT_SECRET,
    redirectUri: `${CLIO_BASE_URL}/oauth/clio/callback`,
  };
}

// One lock for every writer that touches a Client Pipeline item: the stage
// engine and the questionnaire receipt both update the same rows, and two
// locks would not serialize against each other.
const PIPELINE_ITEM_LOCK = createItemLock();

// Flow E stage engine — shares one Graph client across the SharePoint,
// activity-ledger, and mail dependencies.
function buildDefaultStageEngine(mailer, itemLock = createItemLock()) {
  const graphClient = createGraphClient();
  return createStageEngine({
    sharepointClient: createSharepointClient({ graphClient }),
    activityClient: createPipelineActivityClient({ graphClient }),
    itemLock,
    mailer,
    michaelEmail: MICHAEL_EMAIL,
    intakeInvite: {
      enabled: INTAKE_INVITE_ENABLED,
      formUrl: INTAKE_FORM_URL,
      ssnFormUrl: INTAKE_SSN_FORM_URL,
      tokens: INTAKE_TOKENS,
    },
    feeAgreement: {
      enabled: FEE_AGREEMENT_DRAFTS_ENABLED,
      templateSingle: FEE_AGREEMENT_TEMPLATE_SINGLE,
      templateJoint: FEE_AGREEMENT_TEMPLATE_JOINT,
      draftsFolder: FEE_AGREEMENT_DRAFTS_FOLDER,
      driveFiles: createDriveFiles({ graphClient }),
    },
    engagement: {
      enabled: CLIENT_FOLDERS_ENABLED,
      clientFolders: createClientFolders({ graphClient }),
    },
  });
}

function buildDefaultFeeAgreementPage() {
  const config = {
    user: FEE_AGREEMENT_PAGE_USER,
    password: FEE_AGREEMENT_PAGE_PASSWORD,
    templateSingle: FEE_AGREEMENT_TEMPLATE_SINGLE,
    templateJoint: FEE_AGREEMENT_TEMPLATE_JOINT,
  };
  if (!feeAgreementPage.isConfigured(config)) return null;
  return {
    ...config,
    driveFiles: createDriveFiles({ graphClient: createGraphClient() }),
  };
}

// Questionnaire receipt. Off unless its secret is set, which is also what
// gives the stage engine a signer for the lead_id field.
function buildDefaultIntakeReceipt(mailer) {
  if (!INTAKE_TOKENS) return null;
  const graphClient = createGraphClient();
  return createIntakeReceipt({
    sharepoint: createSharepointClient({ graphClient }),
    activity: createPipelineActivityClient({ graphClient }),
    itemLock: PIPELINE_ITEM_LOCK,
    mailer,
    michaelEmail: MICHAEL_EMAIL,
    tokens: INTAKE_TOKENS,
  });
}

// ---------------------------------------------------------------------------
// Calendly HMAC-SHA256 signature validation
// Calendly sends: t=<timestamp>,v1=<sig> in the
// Calendly-Webhook-Signature header.
// ---------------------------------------------------------------------------
function validateCalendlySignature(req, signingKey) {
  if (!signingKey) return false;
  const header = req.headers["calendly-webhook-signature"] || "";
  const parts = Object.fromEntries(
    header.split(",").map((p) => p.split("=", 2)),
  );
  const timestamp = parts["t"];
  const signature = parts["v1"];
  if (!timestamp || !signature) return false;

  // Reject non-numeric timestamps and replays older than 5 minutes.
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) {
    return false;
  }

  const expectedSig = crypto
    .createHmac("sha256", signingKey)
    .update(`${timestamp}.${req.rawBody}`)
    .digest("hex");

  // timingSafeEqual throws on a length mismatch, and a malformed v1= value
  // decodes to a short buffer. Without this guard a junk signature became an
  // exception caught by the route's outer try/catch and answered 500 instead
  // of 401. Comparing lengths first is not a timing leak: the expected length
  // is a constant.
  const received = Buffer.from(signature, "hex");
  const expected = Buffer.from(expectedSig, "hex");
  if (received.length !== expected.length) return false;

  return crypto.timingSafeEqual(received, expected);
}

// ---------------------------------------------------------------------------
// Graph clientState validation
// Graph echoes the subscription's clientState verbatim on every
// notification — a static shared secret, not an HMAC. Still compared
// constant-time (SHA-256 both sides so timingSafeEqual gets equal-length
// buffers), consistent with validateCalendlySignature's discipline.
// ---------------------------------------------------------------------------
function validateGraphClientState(notifications, expected) {
  if (!expected || notifications.length === 0) return false;
  const expectedHash = crypto.createHash("sha256").update(expected).digest();
  return notifications.every((n) => {
    const gotHash = crypto
      .createHash("sha256")
      .update(String(n.clientState || ""))
      .digest();
    return crypto.timingSafeEqual(gotHash, expectedHash);
  });
}

// ---------------------------------------------------------------------------
// App factory — accepts injectable deps so tests can pass a fake
// pipelineSync/mailer instead of hitting real Graph/SharePoint/Mail.
// ---------------------------------------------------------------------------
function createApp({
  pipelineSync = buildDefaultPipelineSync(),
  mailer = buildDefaultMailer(),
  clioGrowClient = buildDefaultClioGrowClient(),
  leadAckEnabled = LEAD_ACK_ENABLED,
  autoApproveEnabled = AUTO_APPROVE_ENABLED,
  stageEngine = null,
  graphClientState = GRAPH_CLIENT_STATE,
  calendlySigningKey = CALENDLY_SIGNING_KEY,
  jotformWebhookSecret = JOTFORM_WEBHOOK_SECRET,
  chatSharepointSync = CHAT_SHAREPOINT_SYNC,
  chatAllowedOrigins = CHAT_ALLOWED_ORIGINS,
  chatRateLimit = 10,
  itemLock = PIPELINE_ITEM_LOCK,
  bookingTokens = buildDefaultBookingTokens(),
  approval = buildDefaultApproval(
    pipelineSync,
    mailer,
    itemLock,
    bookingTokens,
  ),
  decline = buildDefaultDecline(pipelineSync, mailer, itemLock),
  intakeWebhookSecret = JOTFORM_INTAKE_WEBHOOK_SECRET,
  intakeReceipt = buildDefaultIntakeReceipt(mailer),
  intakeFormUrl = INTAKE_FORM_URL,
  feeAgreementForm = buildDefaultFeeAgreementPage(),
  clio = buildDefaultClio(mailer, itemLock),
  clioOAuth = buildDefaultClioOAuth(),
  clioExchangeCode = exchangeClioCode,
} = {}) {
  const app = express();
  // Railway serves this behind a reverse proxy, so req.ip is the proxy's
  // address unless Express is told to read X-Forwarded-For. Without this the
  // rate limiter below keys every request to the same bucket: one caller
  // could burn the shared budget and lock out real Tally, Calendly, and
  // Graph deliveries. `1` trusts exactly one hop — `true` would let a client
  // spoof the header and evade the limit entirely.
  app.set("trust proxy", 1);
  const engine = stageEngine || buildDefaultStageEngine(mailer, itemLock);
  // Trimmed here as well as at the env read, so a secret pasted with a
  // trailing newline does not 401 every Jotform delivery.
  const jotformSecret = String(jotformWebhookSecret || "").trim();
  const intakeSecret = String(intakeWebhookSecret || "").trim();
  const intakeFormId = formIdFromUrl(intakeFormUrl);
  const inFlight = new Set();
  // The server's start-up code runs the Clio webhook renewal on this instance.
  app.locals.clio = clio;

  function trackBackground(promise) {
    const tracked = Promise.resolve(promise);
    inFlight.add(tracked);
    tracked.finally(() => {
      inFlight.delete(tracked);
    });
    return tracked;
  }

  app.locals.drainInFlight = async (timeoutMs = 10_000) => {
    if (inFlight.size === 0) return;
    let timer;
    const all = Promise.allSettled([...inFlight]);
    const timeout = new Promise((resolve) => {
      timer = setTimeout(resolve, timeoutMs);
      if (timer.unref) timer.unref();
    });
    await Promise.race([all, timeout]);
    clearTimeout(timer);
  };

  // `contextLabel` identifies the record and must stay free of contact
  // details, because it is logged. The lead's email is passed separately: it
  // goes under a key lib/logger.js redacts, while the alert email — sent to
  // Michael's own mailbox about his own prospective client — still names them.
  async function syncPipelineSafely(fn, contextLabel, email = "") {
    const who = email ? `${contextLabel} <${email}>` : contextLabel;
    try {
      const result = await fn();
      logger.info(
        {
          scope: "pipeline",
          context: contextLabel,
          email,
          action: result.action,
          itemId: result.itemId || null,
        },
        "sync complete",
      );
      return result;
    } catch (err) {
      logger.error(
        { scope: "pipeline", context: contextLabel, email, err: err.message },
        "sync failed",
      );
      await mailer.sendEmail({
        to: MICHAEL_EMAIL,
        subject: `[ALERT] SharePoint sync failed — ${who}`,
        text: [
          `SharePoint sync failed for: ${who}`,
          ``,
          `Error: ${err.message}`,
          ``,
          `Check Railway logs. No data was lost — the email notification for`,
          `this event already sent.`,
        ].join("\n"),
      });
      return { ok: false, error: err.message };
    }
  }

  async function submitClioGrowSafely({
    log,
    submissionId,
    firstName,
    lastName,
    email,
    phone,
    message,
    referringUrl,
    source,
  }) {
    try {
      const result = await clioGrowClient.submitLead({
        firstName,
        lastName,
        email,
        phone,
        message,
        referringUrl,
        source,
      });
      return {
        ok: true,
        skipped: Boolean(result && result.skipped),
        status: result && result.status ? result.status : null,
        error: null,
      };
    } catch (err) {
      const status = err && typeof err.status === "number" ? err.status : null;
      // Omit raw upstream error body from logs to avoid leaking echoed PII.
      log.error({ submissionId, status }, "clio grow delivery failed");
      const rawMsg = err && err.message ? err.message : String(err);
      const safeError = CLIO_GROW_INBOX_TOKEN
        ? rawMsg.split(CLIO_GROW_INBOX_TOKEN).join("[redacted]")
        : rawMsg;
      return { ok: false, skipped: false, status, error: safeError };
    }
  }

  async function sendClioGrowFailureAlert({
    log,
    submissionId,
    who,
    firstName,
    lastName,
    email,
    phone,
    serviceLabel,
    status,
    error,
    notificationSent,
  }) {
    const footerText = notificationSent
      ? "Check Railway logs. No data was lost — the email notification for this lead already sent."
      : "The email notification for this lead also failed, so this alert may be the only record of it. Check Railway logs.";
    const emailDisplay = email || "(not provided)";
    const phoneDisplay = phone || "(not provided)";
    const emailCell = email
      ? `<a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a>`
      : `(not provided)`;
    const statusDisplay = String(status || "unknown");
    const errorDisplay = error || "Unknown error";
    const alertHtml = `
<div style="font-family:sans-serif;max-width:600px;margin:0 auto">
  <h2 style="color:#c62828">Clio Grow sync failed</h2>
  <p style="color:#0b1d33">Clio Grow Lead Inbox sync failed for <strong>${escapeHtml(who)}</strong>.</p>
  <table style="width:100%;border-collapse:collapse">
    <tr><td style="padding:8px;color:#6b6559;width:110px">Name</td>
        <td style="padding:8px;font-weight:600">${escapeHtml(firstName)} ${escapeHtml(lastName)}</td></tr>
    <tr style="background:#f5f0e8">
        <td style="padding:8px;color:#6b6559">Email</td>
        <td style="padding:8px">${emailCell}</td></tr>
    <tr><td style="padding:8px;color:#6b6559">Phone</td>
        <td style="padding:8px">${escapeHtml(phoneDisplay)}</td></tr>
    <tr style="background:#f5f0e8">
        <td style="padding:8px;color:#6b6559">Service</td>
        <td style="padding:8px">${escapeHtml(serviceLabel)}</td></tr>
    <tr><td style="padding:8px;color:#6b6559">Status</td>
        <td style="padding:8px">${escapeHtml(statusDisplay)}</td></tr>
  </table>
  <div style="margin-top:20px;padding:16px;background:#f5f0e8;border-left:3px solid #c62828">
    <strong>Error:</strong><br/><br/>
    ${escapeHtml(errorDisplay).replace(/\n/g, "<br/>")}
  </div>
  <p style="margin-top:20px;font-size:12px;color:#9a9088">
    ${escapeHtml(footerText)}
  </p>
</div>`;
    try {
      await mailer.sendEmail({
        to: MICHAEL_EMAIL,
        subject: singleLine(`[ALERT] Clio Grow sync failed — ${who}`),
        text: [
          `Clio Grow Lead Inbox sync failed for: ${who}`,
          ``,
          `Name:    ${firstName} ${lastName}`,
          `Email:   ${emailDisplay}`,
          `Phone:   ${phoneDisplay}`,
          `Service: ${serviceLabel}`,
          `Status:  ${statusDisplay}`,
          ``,
          `Error: ${errorDisplay}`,
          ``,
          footerText,
        ].join("\n"),
        html: alertHtml,
      });
    } catch (err) {
      log.error(
        { submissionId, err: err && err.message ? err.message : String(err) },
        "clio grow alert email failed",
      );
    }
  }

  // Sent only for Jotform rejections after the token matched: the sender is
  // Jotform itself, so the rejection means the form's settings drifted and
  // every later consultation request will be lost the same way. Built from a
  // payload that failed validation, so it carries config values only (IDs,
  // form_source), never an answer from rawRequest.
  async function sendJotformRejectionAlert({
    log,
    reason,
    submissionId,
    formId,
    formSource,
    expectedFormId = JOTFORM_FORM_ID,
    targetName = "consultation request",
  }) {
    const show = (value, fallback) =>
      value === undefined || value === null || value === ""
        ? fallback
        : singleLine(String(value)).slice(0, 200);
    const rows = [
      ["Reason", reason],
      ["Submission ID", show(submissionId, "(unknown)")],
      ["Received formID", show(formId, "(missing)")],
      ["Expected formID", expectedFormId],
    ];
    if (formSource !== undefined) {
      rows.push(
        ["Received form_source", show(formSource, "(missing)")],
        ["Expected form_source", "lehr-law-contact"],
      );
    }
    const hint =
      targetName === "consultation request"
        ? "Check the Jotform form's settings (form ID, webhook URL, form_source hidden field). Until they match, consultation requests are rejected and reach neither Clio Grow nor this inbox."
        : `Check the Jotform ${targetName} form's settings (form ID, webhook URL). Until they match, submissions are rejected and dropped.`;
    const html = `
<div style="font-family:sans-serif;max-width:600px;margin:0 auto">
  <h2 style="color:#c62828">Jotform webhook rejected a submission</h2>
  <table style="width:100%;border-collapse:collapse">
${rows
  .map(
    ([key, value]) =>
      `    <tr><td style="padding:8px;color:#6b6559;width:170px">${escapeHtml(key)}</td>
        <td style="padding:8px">${escapeHtml(value)}</td></tr>`,
  )
  .join("\n")}
  </table>
  <p style="margin-top:20px;color:#0b1d33">${escapeHtml(hint)}</p>
</div>`;
    try {
      const result = await mailer.sendEmail({
        to: MICHAEL_EMAIL,
        subject: singleLine(`[ALERT] Jotform submission rejected — ${reason}`),
        text: [
          `The Jotform webhook rejected a submission: ${reason}.`,
          ``,
          ...rows.map(([key, value]) => `${key}: ${value}`),
          ``,
          hint,
        ].join("\n"),
        html,
      });
      if (!result || !result.ok) {
        log.error({ submissionId, reason }, "jotform rejection alert failed");
      }
    } catch (err) {
      log.error(
        {
          submissionId,
          reason,
          err: err && err.message ? err.message : String(err),
        },
        "jotform rejection alert failed",
      );
    }
  }

  // Shared background work for a contact-form lead (Tally or Jotform), run
  // after the webhook has already been answered: pipeline sync → Michael's
  // notification (+ optional lead ack) → Clio Grow (skipped for duplicates)
  // → downstream → Clio failure alert. `extraLines` are form-specific
  // "Label: value" lines appended to Michael's email and the Clio message.
  async function processContactLead({
    log,
    source,
    submissionId,
    formId,
    firstName,
    lastName,
    email,
    rawPhone,
    service,
    message,
    page,
    contractVersion,
    extraLines,
    clioSource,
    serviceLabels = [],
  }) {
    const phone = rawPhone || "(not provided)";
    const label = `${source === "jotform" ? "Jotform" : "Tally"} submission ${submissionId}`;

    const syncResult = await syncPipelineSafely(
      () =>
        pipelineSync.syncTallyMessage({
          submissionId,
          firstName,
          lastName,
          email,
          phone,
          service,
        }),
      label,
      email,
    );

    // Approve / Decline links for Michael: only when the sync landed on
    // exactly one pipeline item, since actions are recorded on that item.
    const APPROVABLE = ["created", "updated", "no-op-duplicate"];
    const isSingleItem = Boolean(
      syncResult.itemId && APPROVABLE.includes(syncResult.action),
    );
    const approveUrl =
      approval && isSingleItem
        ? buildApprovalUrl(
            approval.baseUrl,
            syncResult.itemId,
            approval.tokens.sign(syncResult.itemId),
          )
        : null;
    const declineUrl =
      decline && isSingleItem
        ? buildDeclineUrl(
            decline.baseUrl,
            syncResult.itemId,
            decline.tokens.sign(syncResult.itemId),
          )
        : null;
    // Auto-approval: opted in with AUTO_APPROVE_ENABLED, Jotform only, exactly the trust package, one pipeline
    // item to record against, and only while the acknowledgment email is
    // enabled, because the booking link travels inside it.
    let auto = null;
    const autoEligible =
      autoApproveEnabled &&
      source === "jotform" &&
      approveUrl &&
      leadAckEnabled &&
      email.includes("@") &&
      serviceLabels.length === 1 &&
      serviceLabels[0] === AUTO_APPROVE_LABEL;
    if (autoEligible) {
      try {
        auto = await approval.bookingApproval.sendBookingLink(
          syncResult.itemId,
          {
            by: "Auto",
            buildEmail: (lead, bookingUrl) => ({
              to: lead.email,
              ...buildLeadAckEmail({ firstName, service, bookingUrl }),
            }),
          },
        );
      } catch (err) {
        log.error(
          { submissionId, itemId: syncResult.itemId, err: err.message },
          "automatic booking link failed",
        );
        auto = { status: "failed" };
      }
    }
    // No Approve button once the automatic path has settled the item. The
    // plain acknowledgment is skipped only when the client actually has a
    // link from this request: a fresh send, or a duplicate delivery of a
    // request that was already sent one. A new request on a reused item
    // still gets acknowledged.
    const autoSettled =
      auto !== null &&
      ["sent", "already-sent", "wrong-stage"].includes(auto.status);
    const skipPlainAck =
      auto !== null &&
      (auto.status === "sent" ||
        (auto.status === "already-sent" &&
          syncResult.action === "no-op-duplicate"));
    const notice =
      approval || decline
        ? buildApprovalNotice({
            approveUrl: autoSettled ? null : approveUrl,
            // Decline stays offered after an automatic send: a conflict can
            // surface after the link has gone out (audit #242).
            declineUrl:
              auto !== null && auto.status === "wrong-stage"
                ? null
                : declineUrl,
            auto,
          })
        : null;

    const subjectPrefix =
      syncResult.action === "flagged-multiple" ? "[NEEDS REVIEW] " : "";
    const subject = singleLine(
      `${subjectPrefix}New message from ${firstName} ${lastName} — ${service}`,
    );
    const text = [
      `New contact form submission via lehr-law.com`,
      ``,
      `Name:    ${firstName} ${lastName}`,
      `Email:   ${email}`,
      `Phone:   ${phone}`,
      `Service: ${service}`,
      ...extraLines,
      ...(notice ? [``, ...notice.text] : []),
      ``,
      `Message:`,
      message,
      ``,
      `---`,
      `Submission ID: ${submissionId}`,
      `Form: ${formId} (contract v${contractVersion}, page: ${page})`,
      `Received: ${new Date().toISOString()}`,
    ].join("\n");

    const extraHtml = extraLines.length
      ? `
  <p style="margin-top:20px;color:#0b1d33">
    ${extraLines.map((line) => escapeHtml(line)).join("<br/>\n    ")}
  </p>`
      : "";
    const html = `
<div style="font-family:sans-serif;max-width:600px;margin:0 auto">
  <h2 style="color:#0b1d33">New contact form submission</h2>
  <table style="width:100%;border-collapse:collapse">
    <tr><td style="padding:8px;color:#6b6559;width:100px">Name</td>
        <td style="padding:8px;font-weight:600">${escapeHtml(firstName)} ${escapeHtml(lastName)}</td></tr>
    <tr style="background:#f5f0e8">
        <td style="padding:8px;color:#6b6559">Email</td>
        <td style="padding:8px"><a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a></td></tr>
    <tr><td style="padding:8px;color:#6b6559">Phone</td>
        <td style="padding:8px">${escapeHtml(phone)}</td></tr>
    <tr style="background:#f5f0e8">
        <td style="padding:8px;color:#6b6559">Service</td>
        <td style="padding:8px">${escapeHtml(service)}</td></tr>
  </table>${extraHtml}${notice ? notice.html : ""}
  <div style="margin-top:20px;padding:16px;background:#f5f0e8;border-left:3px solid #c5a55a">
    <strong>Message:</strong><br/><br/>
    ${escapeHtml(message).replace(/\n/g, "<br/>")}
  </div>
  <p style="margin-top:20px;font-size:12px;color:#9a9088">
    Submission ID: ${escapeHtml(submissionId)} &middot; Received: ${new Date().toISOString()}
  </p>
</div>`;

    // Acknowledgment to the lead (Flow D step 5): "received, here's what
    // happens next". Sent regardless of the sync outcome
    // — the message was received either way — but never for payloads that
    // failed validation (those 400'd in the route and no acknowledgment is
    // sent). mailer.sendEmail catches its own failures, so a bad lead
    // address can't break Michael's notification.
    const notificationPromise = Promise.resolve()
      .then(() => mailer.sendEmail({ to: MICHAEL_EMAIL, subject, text, html }))
      .catch((err) => ({
        ok: false,
        error: err && err.message ? err.message : String(err),
      }));
    const leadAckPromise =
      leadAckEnabled && email.includes("@") && !skipPlainAck
        ? Promise.resolve()
            .then(() =>
              mailer.sendEmail({
                to: email,
                ...buildLeadAckEmail({ firstName, service }),
              }),
            )
            .catch((err) => ({
              ok: false,
              error: err && err.message ? err.message : String(err),
            }))
        : Promise.resolve(null);

    const clioMessageLines = [`Service: ${service}`, ...extraLines];
    if (page) clioMessageLines.push(`Page: ${page}`);
    if (message) clioMessageLines.push("", message);
    const clioMessage = clioMessageLines.join("\n");
    const clioReferringUrl =
      safeHttpsUrl(page) || "https://www.lehr-law.com/contact.html";

    const [clioRes, notificationRes, leadAckRes] = await Promise.all([
      syncResult.action !== "no-op-duplicate"
        ? submitClioGrowSafely({
            log,
            submissionId,
            firstName,
            lastName,
            email,
            phone: rawPhone,
            message: clioMessage,
            referringUrl: clioReferringUrl,
            source: clioSource,
          })
        : Promise.resolve(null),
      notificationPromise,
      leadAckPromise,
      forwardDownstream({
        source,
        submissionId,
        formId,
        contractVersion,
        firstName,
        lastName,
        email,
        phone,
        service,
        message,
        page,
        receivedAt: new Date().toISOString(),
      }),
    ]);

    if (leadAckRes && !leadAckRes.ok) {
      log.error(
        { submissionId, error: leadAckRes.error || "unknown" },
        "lead acknowledgment email failed",
      );
    }

    const notificationSent = Boolean(notificationRes && notificationRes.ok);
    // A null clioRes means the pipeline saw a duplicate, so Clio Grow already
    // received this lead the first time round.
    const clioDelivered =
      clioRes === null || Boolean(clioRes.ok && !clioRes.skipped);
    if (!notificationSent && !clioDelivered) {
      log.error({ submissionId }, "all contact lead delivery targets failed");
    }

    if (clioRes && !clioRes.ok) {
      const who = email ? `${label} <${email}>` : label;
      await sendClioGrowFailureAlert({
        log,
        submissionId,
        who,
        firstName,
        lastName,
        email,
        phone,
        serviceLabel: service,
        status: clioRes.status,
        error: clioRes.error,
        notificationSent,
      });
    }
  }

  // Public, unauthenticated endpoints. Generous enough that a real burst
  // (Calendly retries, a Graph notification batch) is never touched.
  const webhookLimiter = rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many requests" },
  });
  // Mounted before express.json deliberately. Behind the parser, a malformed
  // or near-limit body is buffered, parsed, rejected, and logged before the
  // limiter ever sees it — so the cheapest requests to send would be the ones
  // that skip the budget entirely. Scoped to /webhooks so the health check
  // stays unlimited; Railway probes it continuously.
  app.use("/webhooks", webhookLimiter);

  function setPrivatePageHeaders(req, res, next) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Robots-Tag", "noindex");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  }

  function verifyActionLink(
    req,
    res,
    { tokens, log, kind, expiredMessage, invalidMessage },
  ) {
    const { itemId } = req.params;
    const verdict = tokens.verify(itemId, req.query.exp, req.query.sig);
    if (verdict === "ok") return true;
    log.warn({ itemId, verdict }, `${kind} link rejected`);
    if (verdict === "expired") {
      res.status(410).send(
        renderResultPage({
          title: "Link expired",
          message: expiredMessage,
        }),
      );
    } else {
      res.status(403).send(
        renderResultPage({
          title: "Link not valid",
          message: invalidMessage,
        }),
      );
    }
    return false;
  }

  // -------------------------------------------------------------------------
  // GET/POST /approve/:itemId?exp=&sig=
  // One-click approval from Michael's new-lead email. GET only shows a
  // confirmation page: mail scanners fetch every link in incoming mail, so
  // nothing may be sent on GET. POST sends the booking link (once).
  // -------------------------------------------------------------------------
  if (approval) {
    const approveLog = logger.child({ scope: "approve" });

    app.use("/approve", webhookLimiter, setPrivatePageHeaders);

    function checkLink(req, res) {
      return verifyActionLink(req, res, {
        tokens: approval.tokens,
        log: approveLog,
        kind: "approval",
        expiredMessage:
          "This approval link has expired. Send the booking link by hand.",
        invalidMessage: "This approval link is not valid.",
      });
    }

    function wrongStagePage(lead) {
      return renderResultPage({
        title: "Not sent",
        message: `This request is at "${lead.stage}" in the Client Pipeline, so no booking link was sent. Send one by hand if it is needed.`,
      });
    }

    function sentBy(by) {
      return by === "Auto" ? "automatically" : "by Michael";
    }

    app.get("/approve/:itemId", async (req, res) => {
      if (!checkLink(req, res)) return;
      try {
        const lead = await pipelineSync.getLeadForApproval(req.params.itemId);
        if (!lead) {
          return res.status(404).send(
            renderResultPage({
              title: "Request not found",
              message: "This request is no longer in the Client Pipeline.",
            }),
          );
        }
        if (lead.bookingLinkSentAt) {
          return res.send(
            renderResultPage({
              title: "Already sent",
              message: `A booking link was already sent ${sentBy(lead.bookingLinkSentBy)} on ${lead.bookingLinkSentAt}. To send another link, send it by hand.`,
            }),
          );
        }
        if (lead.stage !== "New Inquiry") {
          return res.status(409).send(wrongStagePage(lead));
        }
        return res.send(renderConfirmPage({ lead, action: req.originalUrl }));
      } catch (err) {
        approveLog.error(
          { itemId: req.params.itemId, err: err.message },
          "approval page failed",
        );
        return res.status(502).send(
          renderResultPage({
            title: "Something went wrong",
            message: "The request could not be loaded. Please try again.",
          }),
        );
      }
    });

    app.post("/approve/:itemId", async (req, res) => {
      if (!checkLink(req, res)) return;
      try {
        const result = await approval.bookingApproval.sendBookingLink(
          req.params.itemId,
          {
            by: "Michael",
            buildEmail: (lead, bookingUrl) => ({
              to: lead.email,
              ...buildBookingInviteEmail({
                firstName: lead.firstName,
                bookingUrl,
              }),
            }),
          },
        );
        switch (result.status) {
          case "sent":
            return res.send(
              renderResultPage({
                title: "Booking link sent",
                message: `${result.lead.firstName} ${result.lead.lastName} has been emailed a link to book a consultation.`,
              }),
            );
          case "already-sent":
            return res.send(
              renderResultPage({
                title: "Already sent",
                message: `A booking link was already sent ${sentBy(result.sentBy)} on ${result.sentAt}. To send another link, send it by hand.`,
              }),
            );
          case "wrong-stage":
            return res.status(409).send(wrongStagePage(result.lead));
          case "not-found":
            return res.status(404).send(
              renderResultPage({
                title: "Request not found",
                message: "This request is no longer in the Client Pipeline.",
              }),
            );
          case "no-email":
            return res.status(422).send(
              renderResultPage({
                title: "No email address",
                message:
                  "This request has no email address, so no link was sent.",
              }),
            );
          default:
            return res.status(502).send(
              renderResultPage({
                title: "Not sent",
                message:
                  "The booking link could not be sent. Please try again in a minute.",
              }),
            );
        }
      } catch (err) {
        approveLog.error(
          { itemId: req.params.itemId, err: err.message },
          "approval failed",
        );
        return res.status(502).send(
          renderResultPage({
            title: "Not sent",
            message:
              "The booking link could not be sent. Please try again in a minute.",
          }),
        );
      }
    });
  }

  // -------------------------------------------------------------------------
  // GET/POST /decline/:itemId?exp=&sig=
  // One-click decline from Michael's new-lead email or weekday morning digest.
  // GET only shows the confirmation form; POST executes the decline once.
  // -------------------------------------------------------------------------
  if (decline) {
    const declineLog = logger.child({ scope: "decline" });

    app.use("/decline", webhookLimiter, setPrivatePageHeaders);

    function checkDeclineLink(req, res) {
      return verifyActionLink(req, res, {
        tokens: decline.tokens,
        log: declineLog,
        kind: "decline",
        expiredMessage:
          "This decline link has expired. Close this request by hand in SharePoint.",
        invalidMessage: "This decline link is not valid.",
      });
    }

    function alreadyClosedPage({ stage, closedReason }) {
      const detail = closedReason ? `: ${closedReason}` : "";
      return renderResultPage({
        title: "Already closed",
        message: `This request is already closed (${stage}${detail}).`,
      });
    }

    // Calendly's /scheduling_links has no delete, so a declined client's
    // unused link stays bookable (unused links expire after 90 days).
    const LINK_STILL_WORKS = (sentAt) =>
      `The booking link sent on ${sentAt} still works: Calendly cannot withdraw it. If they book with it, you will get an alert; cancel that booking in Calendly.`;

    function bookingLinkSentPage(sentAt) {
      return renderResultPage({
        title: "Consultation already booked",
        message: `A booking link was sent on ${sentAt} and this request has moved past "Booking Link Sent". Cancel the booking in Calendly, then handle this request by hand in SharePoint.`,
      });
    }

    function wrongDeclineStagePage(stage) {
      return renderResultPage({
        title: "Not declined",
        message: `This request is at "${stage}" in the Client Pipeline, so it cannot be closed from this link. Handle it by hand if needed.`,
      });
    }

    app.get("/decline/:itemId", async (req, res) => {
      if (!checkDeclineLink(req, res)) return;
      try {
        const lead = await pipelineSync.getLeadForApproval(req.params.itemId);
        if (!lead) {
          return res.status(404).send(
            renderResultPage({
              title: "Request not found",
              message: "This request is no longer in the Client Pipeline.",
            }),
          );
        }
        const blocked = declineBlocker(lead);
        if (blocked && blocked.status === "already-closed") {
          return res.send(alreadyClosedPage(lead));
        }
        if (blocked && blocked.status === "booking-link-sent") {
          return res
            .status(409)
            .send(bookingLinkSentPage(lead.bookingLinkSentAt));
        }
        if (blocked) {
          return res.status(409).send(wrongDeclineStagePage(lead.stage));
        }
        return res.send(
          renderDeclineConfirmPage({
            lead,
            action: req.originalUrl,
            emailEnabled: Boolean(decline.emailEnabled),
            linkNote: lead.bookingLinkSentAt
              ? LINK_STILL_WORKS(lead.bookingLinkSentAt)
              : "",
          }),
        );
      } catch (err) {
        declineLog.error(
          { itemId: req.params.itemId, err: err.message },
          "decline page failed",
        );
        return res.status(502).send(
          renderResultPage({
            title: "Something went wrong",
            message: "The request could not be loaded. Please try again.",
          }),
        );
      }
    });

    app.post(
      "/decline/:itemId",
      express.urlencoded({ extended: false, limit: "4kb" }),
      rejectBadBody,
      async (req, res) => {
        if (!checkDeclineLink(req, res)) return;
        try {
          const reason =
            typeof req.body?.reason === "string" ? req.body.reason : "";
          const rawRef = req.body?.includeReferral;
          const includeReferral =
            rawRef === "1" || rawRef === "true" || rawRef === "on";
          const result = await decline.leadDecline.declineLead(
            req.params.itemId,
            { reason, includeReferral },
          );
          switch (result.status) {
            case "invalid-reason":
              return res.status(400).send(
                renderResultPage({
                  title: "Reason required",
                  message: "Choose a reason before submitting.",
                }),
              );
            case "declined": {
              const name =
                `${result.lead.firstName} ${result.lead.lastName}`.trim() ||
                "This request";
              const closed = result.emailed
                ? `${name} was emailed a decline notice and marked "${result.stage}" (${result.closedReason}).`
                : `${name} was marked "${result.stage}" (${result.closedReason}) without emailing the client.`;
              const msg = result.linkSentAt
                ? `${closed} ${LINK_STILL_WORKS(result.linkSentAt)}`
                : closed;
              return res.send(
                renderResultPage({ title: "Request closed", message: msg }),
              );
            }
            case "already-closed":
              return res.send(
                alreadyClosedPage({
                  stage: result.lead.stage,
                  closedReason: result.closedReason,
                }),
              );
            case "booking-link-sent":
              return res.status(409).send(bookingLinkSentPage(result.sentAt));
            case "wrong-stage":
              return res
                .status(409)
                .send(wrongDeclineStagePage(result.lead.stage));
            case "not-found":
              return res.status(404).send(
                renderResultPage({
                  title: "Request not found",
                  message: "This request is no longer in the Client Pipeline.",
                }),
              );
            case "no-email":
              return res.status(422).send(
                renderResultPage({
                  title: "No email address",
                  message:
                    "This request has no email address, so no decline email was sent. Close it silently instead.",
                }),
              );
            default:
              return res.status(502).send(
                renderResultPage({
                  title: "Not closed",
                  message:
                    "The decline could not be completed. Please try again in a minute.",
                }),
              );
          }
        } catch (err) {
          declineLog.error(
            { itemId: req.params.itemId, err: err.message },
            "decline failed",
          );
          return res.status(502).send(
            renderResultPage({
              title: "Not closed",
              message:
                "The decline could not be completed. Please try again in a minute.",
            }),
          );
        }
      },
    );
  }

  // -------------------------------------------------------------------------
  // GET /oauth/clio/start and /oauth/clio/callback
  // One-time Clio authorization. Only mounted while the app's keys are set
  // and CLIO_REFRESH_TOKEN is not, so the pages vanish once setup is done.
  // Whoever completes it sees the token for the Clio account they signed in
  // with, and the service stores nothing, so a stranger finishing the flow
  // gains nothing of Michael's.
  // -------------------------------------------------------------------------
  if (clioOAuth) {
    const oauthLog = logger.child({ scope: "clio-oauth" });
    app.use("/oauth/clio", webhookLimiter, setPrivatePageHeaders);

    app.get("/oauth/clio/start", (req, res) => {
      res.redirect(
        302,
        buildClioAuthorizeUrl({
          clientId: clioOAuth.clientId,
          redirectUri: clioOAuth.redirectUri,
          state: signClioState(clioOAuth.clientSecret),
        }),
      );
    });

    app.get("/oauth/clio/callback", async (req, res) => {
      if (!verifyClioState(clioOAuth.clientSecret, req.query.state)) {
        oauthLog.warn("state rejected");
        return res.status(403).send(
          renderResultPage({
            title: "Link not valid",
            message:
              "This sign-in link has expired or was not started here. Open /oauth/clio/start to begin again.",
          }),
        );
      }
      const code = typeof req.query.code === "string" ? req.query.code : "";
      if (req.query.error || !code) {
        oauthLog.warn({ error: String(req.query.error || "") }, "not granted");
        return res.status(400).send(
          renderResultPage({
            title: "Clio access not granted",
            message:
              "Clio did not grant access, so nothing was set up. Open /oauth/clio/start to try again.",
          }),
        );
      }
      try {
        const token = await clioExchangeCode({
          clientId: clioOAuth.clientId,
          clientSecret: clioOAuth.clientSecret,
          code,
          redirectUri: clioOAuth.redirectUri,
        });
        if (!token.refresh_token) throw new Error("no refresh_token returned");
        oauthLog.info("authorization complete");
        return res
          .status(200)
          .send(renderClioTokenPage({ refreshToken: token.refresh_token }));
      } catch (err) {
        oauthLog.error({ err: err.message }, "code exchange failed");
        return res.status(502).send(
          renderResultPage({
            title: "Clio sign-in failed",
            message:
              "Clio did not accept the sign-in. Open /oauth/clio/start to try again.",
          }),
        );
      }
    });
  }

  const allowedChatOrigins = parseAllowedOrigins(chatAllowedOrigins);
  const allowAllChatOrigins = allowedChatOrigins.includes("*");

  function chatCorsMiddleware(req, res, next) {
    const origin = req.headers.origin;
    const isAllowed =
      allowAllChatOrigins ||
      (Boolean(origin) && allowedChatOrigins.includes(origin));

    res.setHeader("Vary", "Origin");
    if (!isAllowed) {
      return res.status(403).json({ error: "Origin not allowed" });
    }

    res.setHeader("Access-Control-Allow-Origin", origin || "*");
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      return res.status(204).end();
    }
    return next();
  }

  // Strict per-IP rate limit for the public browser-facing chat lead endpoint.
  // Mounted after CORS (so allowed OPTIONS preflights do not burn POST quota,
  // and 429 responses carry CORS headers) and before express.json.
  const chatLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: chatRateLimit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many requests" },
  });
  app.use("/api/chat-lead", chatCorsMiddleware);
  app.use("/api/chat-lead", chatLimiter);

  // express.json rather than a hand-rolled parser, for the `limit`: the
  // previous version concatenated request chunks into a string with no size
  // cap and no error listener, so an oversized or aborted body was
  // unbounded work on a public endpoint. 100kb is far above any real Tally,
  // Calendly, or Graph payload.
  //
  // `verify` runs before parsing, which is the only place the raw bytes are
  // still available — validateCalendlySignature needs them as a string for
  // the HMAC.
  app.use(
    express.json({
      limit: "100kb",
      verify: (req, res, buf) => {
        req.rawBody = buf.toString("utf8");
      },
    }),
  );

  // express.json rejects malformed JSON and oversized bodies by passing an
  // error here. Answer with the status it determined (400 / 413) instead of
  // letting Express's default handler emit an HTML 500 to a webhook sender.
  // Named so a route-level body parser (the Jotform route's express.raw) can
  // reuse it: Express only routes an error to handlers mounted after it.
  function rejectBadBody(err, req, res, next) {
    if (!err) return next();
    const status = err.status || err.statusCode || 400;
    logger.warn(
      { scope: "http", status, err: err.type || err.message },
      "rejected request body",
    );
    if (res.headersSent) return next(err);
    return res.status(status).json({ error: "Invalid request body" });
  }
  app.use(rejectBadBody);

  // -------------------------------------------------------------------------
  // GET/POST /fee-agreement
  // Michael fills in the client's details and downloads the fee agreement
  // draft as a Word file, without going through SharePoint. Behind HTTP Basic
  // Auth. Nothing is emailed or saved: the draft goes only to this browser.
  // -------------------------------------------------------------------------
  app.locals.feeAgreementPageRegistered = false;
  if (feeAgreementForm && feeAgreementPage.isConfigured(feeAgreementForm)) {
    app.locals.feeAgreementPageRegistered = true;
    const feeLog = logger.child({ scope: "fee-agreement-page" });
    const products = productContract.products;

    // Each wrong password is one try, so this caps guessing per address at
    // 30 per 15 minutes. Michael needs a handful.
    const feePageLimiter = rateLimit({
      windowMs: 15 * 60_000,
      limit: 30,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: "Too many requests. Try again in 15 minutes.",
    });

    function requireLogin(req, res, next) {
      // Railway sets X-Forwarded-Proto. Over plain HTTP the browser would
      // send the password in the clear, so refuse before asking for it.
      if (req.get("x-forwarded-proto") && req.protocol !== "https") {
        return res.status(403).send("Use https.");
      }
      if (
        !feeAgreementPage.checkBasicAuth(
          req.get("authorization"),
          feeAgreementForm,
        )
      ) {
        if (req.get("authorization")) feeLog.warn("login rejected");
        res.setHeader(
          "WWW-Authenticate",
          `Basic realm="${feeAgreementPage.REALM}", charset="UTF-8"`,
        );
        return res.status(401).send("Sign-in required.");
      }
      return next();
    }

    // Browsers send the saved Basic Auth login with a form posted from any
    // site, so a cross-site POST is refused. With no draft saved or sent the
    // harm would be small, but the page has no reason to accept one.
    function sameOriginOnly(req, res, next) {
      const site = req.get("sec-fetch-site");
      if (site && site !== "same-origin" && site !== "none") {
        return res.status(403).send("Cross-site request refused.");
      }
      const origin = req.get("origin");
      if (origin) {
        let host;
        try {
          host = new URL(origin).host;
        } catch {
          host = "";
        }
        if (host !== req.get("host")) {
          return res.status(403).send("Cross-site request refused.");
        }
      }
      return next();
    }

    app.use(
      "/fee-agreement",
      feePageLimiter,
      setPrivatePageHeaders,
      requireLogin,
    );

    app.get("/fee-agreement", (req, res) => {
      res.send(feeAgreementPage.renderFeeAgreementForm({ products }));
    });

    app.post(
      "/fee-agreement",
      sameOriginOnly,
      express.urlencoded({ extended: false, limit: "8kb" }),
      rejectBadBody,
      async (req, res) => {
        const body = req.body || {};
        const fields = feeAgreementPage.formToFields(body, products);
        const now = new Date();
        const built = buildFeeAgreementData(fields, {
          now,
          labels: feeAgreementPage.FORM_LABELS,
        });
        if (!built.ok) {
          return res.status(400).send(
            feeAgreementPage.renderFeeAgreementForm({
              products,
              values: body,
              problems: built.problems,
              warnings: built.warnings,
            }),
          );
        }
        if (built.warnings.length > 0 && body.acknowledged !== "1") {
          return res.send(
            feeAgreementPage.renderFeeAgreementForm({
              products,
              values: body,
              warnings: built.warnings,
            }),
          );
        }
        const templatePath = built.data.joint
          ? feeAgreementForm.templateJoint
          : feeAgreementForm.templateSingle;
        try {
          const template =
            await feeAgreementForm.driveFiles.downloadByPath(templatePath);
          const docx = renderFeeAgreement(template, built.data);
          const fileName = `${draftBaseName(fields, now)}.docx`;
          feeLog.info(
            { joint: built.data.joint },
            "fee agreement draft downloaded",
          );
          res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          );
          res.setHeader(
            "Content-Disposition",
            `attachment; filename="fee-agreement-draft.docx"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
          );
          return res.send(docx);
        } catch (err) {
          const templateProblem = err instanceof FeeTemplateError;
          feeLog.error(
            { err: err.message, status: err.status },
            "fee agreement draft failed",
          );
          return res.status(templateProblem ? 422 : 502).send(
            feeAgreementPage.renderFeeAgreementForm({
              products,
              values: body,
              problems: [
                templateProblem
                  ? err.message
                  : "The template could not be loaded from SharePoint. Try again; if it keeps failing, check the template path setting.",
              ],
            }),
          );
        }
      },
    );
  }

  // -------------------------------------------------------------------------
  // Health check
  // -------------------------------------------------------------------------
  app.get("/", (req, res) => {
    res.json({ ok: true, service: "lehr-law-webhook-server", ts: new Date() });
  });

  // -------------------------------------------------------------------------
  // POST /webhooks/tally (retired — both Tally forms are decommissioned)
  // -------------------------------------------------------------------------
  app.post("/webhooks/tally", (req, res) => {
    logger.warn({ scope: "tally" }, "rejected request to retired tally route");
    return res.status(410).json({ error: "Tally webhook retired" });
  });

  function requireQueryToken(expectedSecret, scope, unsetMessage) {
    const log = logger.child({ scope });
    return (req, res, next) => {
      if (!expectedSecret) {
        log.error(unsetMessage || "webhook secret not configured");
        return res.status(401).json({ error: "Unauthorized" });
      }
      const token = req.query.token;
      const expected = Buffer.from(expectedSecret);
      const given = Buffer.from(typeof token === "string" ? token : "");
      if (
        given.length !== expected.length ||
        !crypto.timingSafeEqual(given, expected)
      ) {
        log.warn("invalid token");
        return res.status(401).json({ error: "Unauthorized" });
      }
      return next();
    };
  }

  // -------------------------------------------------------------------------
  // POST /webhooks/jotform?token=<secret>
  // Jotform sends multipart/form-data: formID, submissionID, and rawRequest
  // (a JSON string of every answer, keyed q<id>_<uniqueName>).
  // -------------------------------------------------------------------------
  app.post(
    "/webhooks/jotform",
    requireQueryToken(
      jotformSecret,
      "jotform",
      "JOTFORM_WEBHOOK_SECRET not configured",
    ),
    express.raw({ type: "multipart/form-data", limit: "100kb" }),
    rejectBadBody,
    async (req, res) => {
      const log = logger.child({ scope: "jotform" });
      let submissionId;
      try {
        let fields;
        try {
          if (!Buffer.isBuffer(req.body)) throw new Error("not multipart");
          const form = await new Response(req.body, {
            headers: { "content-type": req.headers["content-type"] },
          }).formData();
          fields = Object.fromEntries(form);
        } catch (err) {
          log.warn({ reason: err.message }, "unparseable form body");
          return res.status(400).json({ error: "Invalid request body" });
        }

        // From here on the token matched, so a rejection is configuration
        // drift on Jotform's side rather than stray traffic: log at error
        // and alert Michael, after answering, because later leads will fail
        // the same way.
        const parsed = parseJotformWebhook(fields);
        if (!parsed.ok) {
          log.error({ reason: parsed.error }, "rejected malformed payload");
          res.status(400).json({ error: "Invalid payload" });
          sendJotformRejectionAlert({
            log,
            reason: "malformed payload",
            submissionId:
              typeof fields.submissionID === "string"
                ? fields.submissionID
                : undefined,
            formId:
              typeof fields.formID === "string" ? fields.formID : undefined,
          });
          return;
        }
        const { formID, rawRequest } = parsed.data;
        submissionId = parsed.data.submissionID;

        if (formID !== JOTFORM_FORM_ID) {
          log.error({ submissionId, formId: formID }, "unknown formID");
          res.status(400).json({ error: "Unknown form" });
          sendJotformRejectionAlert({
            log,
            reason: "unknown formID",
            submissionId,
            formId: formID,
          });
          return;
        }

        const lead = normalizeJotformSubmission(rawRequest);
        if (lead.formSource !== "lehr-law-contact") {
          log.error(
            { submissionId, formSource: lead.formSource },
            "unexpected form_source",
          );
          res.status(400).json({ error: "Invalid form_source" });
          sendJotformRejectionAlert({
            log,
            reason: "form_source mismatch",
            submissionId,
            formId: formID,
            formSource: lead.formSource,
          });
          return;
        }

        // Contact details sit under keys lib/logger.js redacts.
        log.info(
          {
            submissionId,
            firstName: lead.firstName,
            lastName: lead.lastName,
            email: lead.email,
          },
          "submission received",
        );

        const extraLines = [];
        if (lead.spouseName) {
          extraLines.push(`Spouse/partner: ${lead.spouseName}`);
        }
        if (lead.leadSource) extraLines.push(`Lead source: ${lead.leadSource}`);
        if (lead.howHeard)
          extraLines.push(`How they heard about Michael: ${lead.howHeard}`);
        if (lead.serviceLabels.length) {
          extraLines.push(`Services: ${lead.serviceLabels.join(", ")}`);
        }

        // Respond before the slow work, as for Tally.
        res.json({ ok: true, submissionId });

        trackBackground(
          processContactLead({
            log,
            source: "jotform",
            submissionId,
            formId: formID,
            firstName: lead.firstName,
            lastName: lead.lastName,
            email: lead.email,
            rawPhone: lead.phone,
            service: lead.service,
            message: lead.notes,
            page: lead.page,
            contractVersion: lead.contractVersion,
            extraLines,
            clioSource: "Website Consultation Request",
            serviceLabels: lead.serviceLabels,
          }).catch((err) => {
            log.error(
              { submissionId, err: err.message },
              "background processing failed",
            );
          }),
        );
      } catch (err) {
        log.error({ submissionId, err: err.message }, "handler error");
        if (!res.headersSent) {
          res.status(500).json({ error: "Internal server error" });
        }
      }
    },
  );

  // -------------------------------------------------------------------------
  // POST /webhooks/calendly
  // Calendly sends: { event, created_at, created_by, payload: { uri, event, invitee } }
  // Supported events: invitee.created, invitee.canceled
  // -------------------------------------------------------------------------
  // -------------------------------------------------------------------------
  // POST /webhooks/jotform-intake?token=<secret>
  // The completed intake questionnaire. Marks its Client Pipeline row as
  // received; the answers stay in Jotform, and nothing files them into the
  // matter folder yet.
  //
  // Registered only when the secret and a derivable form id are both present,
  // so an unconfigured deploy exposes nothing. The 1mb limit is deliberately
  // larger than the 100kb on /webhooks/jotform: that form is six fields, this
  // one is 14 pages, and a 413 would discard a completed questionnaire.
  // -------------------------------------------------------------------------
  // Recorded rather than recomputed, so the startup log cannot report a
  // route that does not exist. All three parts are needed: the secret both
  // authenticates the call and derives the lead_id key, the form id comes
  // from INTAKE_FORM_URL, and the receipt is null until the secret is set.
  app.locals.intakeWebhookRegistered = Boolean(
    intakeSecret && intakeFormId && intakeReceipt,
  );
  if (app.locals.intakeWebhookRegistered) {
    app.post(
      "/webhooks/jotform-intake",
      requireQueryToken(
        intakeSecret,
        "jotform-intake",
        "JOTFORM_INTAKE_WEBHOOK_SECRET not configured",
      ),
      express.raw({ type: "multipart/form-data", limit: "1mb" }),
      rejectBadBody,
      async (req, res) => {
        const log = logger.child({ scope: "jotform-intake" });
        try {
          let fields;
          try {
            if (!Buffer.isBuffer(req.body)) throw new Error("not multipart");
            const form = await new Response(req.body, {
              headers: { "content-type": req.headers["content-type"] },
            }).formData();
            fields = Object.fromEntries(form);
          } catch (err) {
            log.warn({ reason: err.message }, "unparseable form body");
            return res.status(400).json({ error: "Invalid request body" });
          }
          const parsed = parseJotformWebhook(fields);
          if (!parsed.ok) {
            log.error({ reason: parsed.error }, "rejected malformed payload");
            res.status(400).json({ error: "Invalid payload" });
            sendJotformRejectionAlert({
              log,
              reason: "malformed intake payload",
              submissionId:
                typeof fields.submissionID === "string"
                  ? fields.submissionID
                  : undefined,
              formId:
                typeof fields.formID === "string" ? fields.formID : undefined,
              expectedFormId: intakeFormId,
              targetName: "intake questionnaire",
            });
            return;
          }
          const { formID, rawRequest, submissionID } = parsed.data;
          if (formID !== intakeFormId) {
            // The token matched, so this is configuration drift rather than
            // stray traffic: the webhook is on the wrong form, or
            // INTAKE_FORM_URL moved without the webhook following.
            log.error(
              { submissionId: submissionID, formId: formID },
              "payload is not from the questionnaire form",
            );
            res.status(400).json({ error: "Unknown form" });
            sendJotformRejectionAlert({
              log,
              reason: "unknown intake formID",
              submissionId: submissionID,
              formId: formID,
              expectedFormId: intakeFormId,
              targetName: "intake questionnaire",
            });
            return;
          }
          const { leadToken, email } = normalizeIntakeSubmission(rawRequest);
          // 200 even when unmatched or failed: the submission has been taken
          // responsibility for (Michael is emailed), and a non-2xx would have
          // Jotform redeliver it indefinitely.
          const result = await intakeReceipt.recordIntakeReceived({
            leadToken,
            email,
            submissionId: submissionID,
          });
          return res.json({ ok: true, outcome: result.outcome });
        } catch (err) {
          log.error({ err: err.message }, "handler error");
          if (!res.headersSent) {
            return res.status(500).json({ error: "Internal server error" });
          }
        }
      },
    );
  }

  // A real cancellation strands the client: the single-use link that booked
  // the consultation is spent. Whether a new link goes out automatically is
  // Michael's policy decision [D6] (docs/client-pipeline.md Flow C), so for
  // now the alert says what to do by hand.
  const SPENT_LINK_NOTE =
    "The client's single-use booking link is used up, so they cannot rebook with it. If they should rebook, reply with a new scheduling link.";

  app.post("/webhooks/calendly", (req, res) => {
    const log = logger.child({ scope: "calendly" });
    let eventType;
    try {
      // Validate HMAC signature
      if (!validateCalendlySignature(req, calendlySigningKey)) {
        log.warn("invalid signature - rejecting");
        return res.status(401).json({ error: "Invalid signature" });
      }

      const parsed = parseCalendlyWebhook(req.body);
      if (!parsed.ok) {
        log.warn({ reason: parsed.error }, "rejected malformed payload");
        return res.status(400).json({ error: "Invalid payload" });
      }
      const body = parsed.data;
      eventType = body.event;
      const payload = body.payload;
      // Two payload shapes reach this handler (see lib/schemas.js). In the
      // older, enriched one the invitee sits under payload.invitee and
      // payload.event is the expanded scheduled event. In Calendly's current
      // v2 delivery, payload IS the invitee (name, email and cancellation at
      // its top level), payload.event is only the scheduled-event URI, and
      // the event details are in payload.scheduled_event.
      const invitee = payload.invitee || payload;
      const event =
        payload.event && typeof payload.event === "object"
          ? payload.event
          : payload.scheduled_event || {};
      // The invitee's own URI is the stable idempotency key — present and
      // unchanged across both invitee.created and invitee.canceled for the
      // same booking.
      const eventUri = payload?.uri || "";

      const name =
        invitee.name ||
        `${invitee.first_name || ""} ${invitee.last_name || ""}`.trim();
      const email = invitee.email || "";
      const formatPacific = (iso) =>
        new Date(iso).toLocaleString("en-US", {
          timeZone: "America/Los_Angeles",
          weekday: "long",
          year: "numeric",
          month: "long",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          timeZoneName: "short",
        });
      const startTime = event.start_time
        ? formatPacific(event.start_time)
        : "(unknown)";
      // A reschedule arrives as invitee.canceled (rescheduled: true) for the
      // old booking plus invitee.created (old_invitee set) for the new one,
      // in either order. Per docs/client-pipeline.md Flow B it is one change
      // of time, not a cancellation followed by a fresh booking.
      const rescheduledAway = invitee.rescheduled === true;
      // The signed tag our single-use links carry (lib/booking-approval.js);
      // null for a forged, expired or absent one.
      const taggedItemId = itemIdFromBookingTag(
        bookingTokens,
        (invitee.tracking || payload.tracking || {}).utm_content,
      );
      const rescheduledInto = Boolean(invitee.old_invitee);
      const eventName = event.name || "Estate Planning Consultation";
      // Rendered into href attributes below. escapeHtml cannot reject a
      // `javascript:` scheme, so these are scheme-checked here instead; a
      // rejected value becomes "" and the link is simply omitted.
      const cancelUrl = safeHttpsUrl(payload?.cancel_url);
      const rescheduleUrl = safeHttpsUrl(payload?.reschedule_url);

      // Questions & answers (custom intake questions from the Calendly form)
      const qas = (payload?.questions_and_answers || [])
        .map((qa) => `${qa.question}: ${qa.answer}`)
        .join("\n");

      log.info(
        {
          eventType,
          name,
          email,
          startTime,
          rescheduled: rescheduledAway || rescheduledInto,
        },
        "booking event",
      );

      // Respond immediately — the SharePoint sync and email send continue
      // in the background below (see the /webhooks/tally handler for why).
      res.json({ ok: true, event: eventType });

      trackBackground(
        (async () => {
          if (eventType === "invitee.created") {
            const syncResult = await syncPipelineSafely(
              () =>
                pipelineSync.syncCalendlyBooking({
                  eventUri,
                  name,
                  email,
                  startTime: event.start_time,
                  endTime: event.end_time,
                  timeZone: "America/Los_Angeles",
                  cancelUrl,
                  rescheduleUrl,
                  itemId: taggedItemId,
                }),
              `Calendly booking ${eventUri}`,
              email,
            );

            const declinedBooked = syncResult.action === "declined-booked";
            const subjectPrefix = declinedBooked
              ? "[DECLINED CLIENT BOOKED] "
              : syncResult.action === "flagged-multiple"
                ? "[NEEDS REVIEW] "
                : "";
            const declinedLines = declinedBooked
              ? [
                  `This client's request was closed as "${syncResult.stage}"${syncResult.closedReason ? ` (${syncResult.closedReason})` : ""} on pipeline item ${syncResult.itemId}, but they booked with the link sent earlier.`,
                  `The booking was not added to the pipeline. Cancel it in Calendly if it should not go ahead: ${cancelUrl}`,
                ]
              : [];
            const previousStart =
              rescheduledInto && syncResult.previousStart
                ? formatPacific(syncResult.previousStart)
                : "";
            if (rescheduledInto) {
              log.info(
                { email, from: previousStart || "(unknown)", to: startTime },
                "consultation rescheduled",
              );
            }
            const heading = rescheduledInto
              ? "Consultation rescheduled"
              : "New consultation booked";
            const subject = singleLine(
              rescheduledInto
                ? `${subjectPrefix}Rescheduled: ${name} — now ${startTime}`
                : `${subjectPrefix}New booking: ${name} — ${startTime}`,
            );
            const text = [
              rescheduledInto
                ? `Consultation rescheduled via Calendly`
                : `New consultation booked via Calendly`,
              ``,
              ...(declinedBooked ? [...declinedLines, ``] : []),
              `Name:    ${name}`,
              `Email:   ${email}`,
              `Event:   ${eventName}`,
              `Time:    ${startTime}`,
              ...(previousStart ? [`Was:     ${previousStart}`] : []),
              qas ? `\nResponses:\n${qas}` : "",
              ``,
              `Reschedule: ${rescheduleUrl}`,
              `Cancel:     ${cancelUrl}`,
              ``,
              `Received: ${new Date().toISOString()}`,
            ].join("\n");

            const html = `
<div style="font-family:sans-serif;max-width:600px;margin:0 auto">
  <h2 style="color:#0b1d33">${heading}</h2>${
    declinedBooked
      ? `
  <p style="padding:12px;background:#fdecea;border-left:3px solid #c62828">${declinedLines.map(escapeHtml).join("<br/>")}</p>`
      : ""
  }
  <table style="width:100%;border-collapse:collapse">
    <tr><td style="padding:8px;color:#6b6559;width:100px">Name</td>
        <td style="padding:8px;font-weight:600">${escapeHtml(name)}</td></tr>
    <tr style="background:#f5f0e8">
        <td style="padding:8px;color:#6b6559">Email</td>
        <td style="padding:8px"><a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a></td></tr>
    <tr><td style="padding:8px;color:#6b6559">Time</td>
        <td style="padding:8px;font-weight:600;color:#c5a55a">${escapeHtml(startTime)}</td></tr>${
          previousStart
            ? `
    <tr><td style="padding:8px;color:#6b6559">Was</td>
        <td style="padding:8px">${escapeHtml(previousStart)}</td></tr>`
            : ""
        }
    <tr style="background:#f5f0e8">
        <td style="padding:8px;color:#6b6559">Event</td>
        <td style="padding:8px">${escapeHtml(eventName)}</td></tr>
  </table>
  ${
    qas
      ? `<div style="margin-top:20px;padding:16px;background:#f5f0e8;border-left:3px solid #c5a55a">
           <strong>Intake responses:</strong><br/><br/>
           ${escapeHtml(qas).replace(/\n/g, "<br/>")}
         </div>`
      : ""
  }
  <div style="margin-top:20px">
    <a href="${escapeHtml(rescheduleUrl)}" style="margin-right:16px;color:#0b1d33">Reschedule</a>
    <a href="${escapeHtml(cancelUrl)}" style="color:#c62828">Cancel</a>
  </div>
  <p style="margin-top:20px;font-size:12px;color:#9a9088">
    Received: ${new Date().toISOString()}
  </p>
</div>`;

            await Promise.all([
              mailer.sendEmail({ to: MICHAEL_EMAIL, subject, text, html }),
              forwardDownstream({
                source: "calendly",
                eventType: rescheduledInto
                  ? "booking.rescheduled"
                  : "booking.created",
                name,
                email,
                eventName,
                startTime: event.start_time,
                endTime: event.end_time,
                questionsAndAnswers: payload?.questions_and_answers || [],
                cancelUrl,
                rescheduleUrl,
                receivedAt: new Date().toISOString(),
              }),
            ]);
          } else if (eventType === "invitee.canceled" && rescheduledAway) {
            // The old half of a reschedule. The matching invitee.created
            // moves the pipeline row and tells Michael the new time, so this
            // sends no "canceled" alert and leaves the row's Stage alone:
            // setting Consult Cancelled here could land after that update.
            log.info(
              { email, was: startTime },
              "old booking superseded by a reschedule",
            );
          } else if (eventType === "invitee.canceled") {
            const reason = invitee?.cancellation?.reason || "(no reason given)";
            const subject = singleLine(`Booking canceled: ${name}`);
            const text = [
              `Consultation canceled`,
              ``,
              `Name:   ${name}`,
              `Email:  ${email}`,
              `Event:  ${eventName}`,
              `Time:   ${startTime}`,
              `Reason: ${reason}`,
              ``,
              SPENT_LINK_NOTE,
              ``,
              `Received: ${new Date().toISOString()}`,
            ].join("\n");

            const html = `
<div style="font-family:sans-serif;max-width:600px;margin:0 auto">
  <h2 style="color:#c62828">Consultation canceled</h2>
  <table style="width:100%;border-collapse:collapse">
    <tr><td style="padding:8px;color:#6b6559;width:100px">Name</td>
        <td style="padding:8px;font-weight:600">${escapeHtml(name)}</td></tr>
    <tr style="background:#f5f0e8">
        <td style="padding:8px;color:#6b6559">Email</td>
        <td style="padding:8px"><a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a></td></tr>
    <tr><td style="padding:8px;color:#6b6559">Was</td>
        <td style="padding:8px">${escapeHtml(startTime)}</td></tr>
    <tr style="background:#f5f0e8">
        <td style="padding:8px;color:#6b6559">Reason</td>
        <td style="padding:8px">${escapeHtml(reason)}</td></tr>
  </table>
  <p style="margin-top:20px">${escapeHtml(SPENT_LINK_NOTE)}</p>
  <p style="margin-top:20px;font-size:12px;color:#9a9088">
    Received: ${new Date().toISOString()}
  </p>
</div>`;

            await Promise.all([
              mailer.sendEmail({ to: MICHAEL_EMAIL, subject, text, html }),
              forwardDownstream({
                source: "calendly",
                eventType: "booking.canceled",
                name,
                email,
                eventName,
                startTime: event.start_time,
                cancellationReason: reason,
                receivedAt: new Date().toISOString(),
              }),
            ]);

            await syncPipelineSafely(
              () => pipelineSync.syncCalendlyCancellation({ eventUri }),
              `Calendly cancellation ${eventUri}`,
              email,
            );
          } else {
            log.info({ eventType }, "unhandled event type");
          }
        })().catch((err) => {
          log.error(
            { eventType, err: err.message },
            "background processing failed",
          );
        }),
      );
    } catch (err) {
      log.error({ err: err.message }, "handler error");
      if (!res.headersSent) {
        res.status(500).json({ error: "Internal server error" });
      }
    }
  });

  // -------------------------------------------------------------------------
  // POST /webhooks/graph-pipeline
  // Graph change notifications for the Client Pipeline list (Flow E).
  // Notifications carry no item data — the stage engine delta-queries the
  // list to find what changed.
  // -------------------------------------------------------------------------
  app.post("/webhooks/graph-pipeline", (req, res) => {
    const log = logger.child({ scope: "graph-pipeline" });
    try {
      // Subscription-creation validation handshake: echo the token as
      // text/plain within 10 seconds, before touching any Graph state —
      // it fires before a subscription exists to look anything up against.
      if (req.query.validationToken) {
        return res
          .status(200)
          .type("text/plain")
          .send(req.query.validationToken);
      }

      const parsedGraph = parseGraphNotification(req.body);
      if (!parsedGraph.ok) {
        log.warn({ reason: parsedGraph.error }, "rejected malformed payload");
        return res.status(400).json({ error: "Invalid payload" });
      }
      const notifications = parsedGraph.data.value;
      if (!validateGraphClientState(notifications, graphClientState)) {
        log.warn("clientState rejected");
        return res.status(401).json({ error: "Invalid clientState" });
      }

      // Graph enforces a fast-ack SLA on notification endpoints — respond
      // now, process in the background (same pattern as the other hooks).
      res.status(202).send();

      trackBackground(
        (async () => {
          const outcomes = await engine.processNotifications();
          const acted = outcomes.filter(
            (o) => o.action !== "skip" && o.action !== "unhandled",
          );
          log.info(
            { changed: outcomes.length, acted: acted.length },
            "delta processed",
          );
        })().catch((err) => {
          log.error({ err: err.message }, "background processing failed");
        }),
      );
    } catch (err) {
      log.error({ err: err.message }, "handler error");
      if (!res.headersSent) {
        res.status(500).json({ error: "Internal server error" });
      }
    }
  });

  // -------------------------------------------------------------------------
  // POST /webhooks/clio
  // Clio Manage webhook deliveries (lib/clio-webhooks.js). A request with an
  // X-Hook-Secret header is a handshake for a webhook this service created;
  // every other request must carry a valid X-Hook-Signature. Clio waits only
  // briefly, so events are acknowledged first and processed in the
  // background. 410 when the feature is off: Clio disables a webhook that
  // answers 410 rather than retrying it.
  // -------------------------------------------------------------------------
  app.post("/webhooks/clio", (req, res) => {
    const log = logger.child({ scope: "clio" });
    if (!clio) return res.status(410).json({ error: "Gone" });
    try {
      const handshakeSecret = req.get("x-hook-secret");
      if (handshakeSecret) {
        const parsed = parseClioHandshake(req.body);
        if (!parsed.ok) {
          log.warn({ reason: parsed.error }, "rejected malformed handshake");
          return res.status(400).json({ error: "Invalid payload" });
        }
        const webhookId = parsed.data.data.webhook_id;
        const echo = clio.webhooks.recordHandshake(webhookId, handshakeSecret);
        if (echo) res.set("X-Hook-Secret", handshakeSecret);
        log.info({ webhookId, echoed: echo }, "handshake received");
        return res.status(200).json({ ok: true });
      }

      const match = clio.webhooks.verify(
        req.rawBody,
        req.get("x-hook-signature"),
      );
      if (!match) {
        log.warn("signature rejected");
        return res.status(401).json({ error: "Invalid signature" });
      }
      const parsed = parseClioEvent(req.body);
      if (!parsed.ok) {
        log.warn({ reason: parsed.error }, "rejected malformed payload");
        return res.status(400).json({ error: "Invalid payload" });
      }
      const recordId = parsed.data.data.id;
      const clioEvent = parsed.data.meta.event;
      res.status(200).json({ ok: true });

      trackBackground(
        clio.paymentSync
          .handleEvent({ model: match.model, id: recordId })
          .then((result) => {
            log.info(
              { model: match.model, event: clioEvent, ...result },
              "event processed",
            );
          })
          .catch(async (err) => {
            log.error(
              { model: match.model, recordId, err: err.message },
              "event processing failed",
            );
            // Clio already has its 200, so it will not resend this event.
            await mailer
              .sendEmail({
                to: MICHAEL_EMAIL,
                subject: `[ALERT] Clio sync failed — ${match.model} ${recordId}`,
                text: [
                  `The website could not process a Clio ${match.model} event (Clio id ${recordId}).`,
                  "",
                  `Error: ${err.message}`,
                  "",
                  "If it was a matter, set ClioMatterID on its pipeline item by hand. If it was a paid bill, record the payment by hand.",
                ].join("\n"),
              })
              .catch(() => {});
          }),
      );
    } catch (err) {
      log.error({ err: err.message }, "handler error");
      if (!res.headersSent) {
        res.status(500).json({ error: "Internal server error" });
      }
    }
  });

  // -------------------------------------------------------------------------
  // POST /api/chat-lead
  // Website Assistant guided concierge lead submission.
  // Runs all delivery steps before answering so a total outage surfaces as
  // 502 and the browser keeps the visitor's inputs intact.
  // -------------------------------------------------------------------------
  app.post("/api/chat-lead", async (req, res) => {
    const log = logger.child({ scope: "chat-lead" });
    try {
      const parsed = parseChatLead(req.body);
      if (!parsed.ok) {
        log.warn({ reason: parsed.error }, "rejected malformed payload");
        return res.status(400).json({ error: "Invalid payload" });
      }
      const body = parsed.data;
      const submissionId = body.submissionId || crypto.randomUUID();

      if (body.website.trim()) {
        log.info({ action: "honeypot" }, "honeypot triggered");
        return res.json({ ok: true, submissionId });
      }

      const serviceLabel =
        SERVICE_LABELS.get(body.serviceCode) || "Not sure yet / another need";
      const referringUrl =
        safeHttpsUrl(body.referringUrl) || "https://www.lehr-law.com/";

      // firstName/lastName/email are redacted by lib/logger.js.
      log.info(
        {
          submissionId,
          firstName: body.firstName,
          lastName: body.lastName,
          email: body.email,
          serviceCode: body.serviceCode,
        },
        "chat lead received",
      );

      const emailDisplay = body.email || "(not provided)";
      const phoneDisplay = body.phone || "(not provided)";
      const topicDisplay = body.topic || "(none)";
      const receivedAt = new Date().toISOString();

      const subject = singleLine(
        `[Website Assistant] New lead from ${body.firstName} ${body.lastName} — ${serviceLabel}`,
      );
      const text = [
        `New Website Assistant inquiry via lehr-law.com`,
        ``,
        `Name:          ${body.firstName} ${body.lastName}`,
        `Email:         ${emailDisplay}`,
        `Phone:         ${phoneDisplay}`,
        `Service:       ${serviceLabel}`,
        `Topic:         ${topicDisplay}`,
        `Referring URL: ${referringUrl}`,
        ``,
        `Message:`,
        body.message,
        ``,
        `---`,
        `Submission ID: ${submissionId}`,
        `Received: ${receivedAt}`,
      ].join("\n");

      const emailCell = body.email
        ? `<a href="mailto:${escapeHtml(body.email)}">${escapeHtml(body.email)}</a>`
        : `(not provided)`;
      const html = `
<div style="font-family:sans-serif;max-width:600px;margin:0 auto">
  <h2 style="color:#0b1d33">New Website Assistant inquiry</h2>
  <table style="width:100%;border-collapse:collapse">
    <tr><td style="padding:8px;color:#6b6559;width:110px">Name</td>
        <td style="padding:8px;font-weight:600">${escapeHtml(body.firstName)} ${escapeHtml(body.lastName)}</td></tr>
    <tr style="background:#f5f0e8">
        <td style="padding:8px;color:#6b6559">Email</td>
        <td style="padding:8px">${emailCell}</td></tr>
    <tr><td style="padding:8px;color:#6b6559">Phone</td>
        <td style="padding:8px">${escapeHtml(phoneDisplay)}</td></tr>
    <tr style="background:#f5f0e8">
        <td style="padding:8px;color:#6b6559">Service</td>
        <td style="padding:8px">${escapeHtml(serviceLabel)}</td></tr>
    <tr><td style="padding:8px;color:#6b6559">Topic</td>
        <td style="padding:8px">${escapeHtml(topicDisplay)}</td></tr>
    <tr style="background:#f5f0e8">
        <td style="padding:8px;color:#6b6559">Page</td>
        <td style="padding:8px"><a href="${escapeHtml(referringUrl)}">${escapeHtml(referringUrl)}</a></td></tr>
  </table>
  <div style="margin-top:20px;padding:16px;background:#f5f0e8;border-left:3px solid #c5a55a">
    <strong>Message:</strong><br/><br/>
    ${escapeHtml(body.message).replace(/\n/g, "<br/>")}
  </div>
  <p style="margin-top:20px;font-size:12px;color:#9a9088">
    Submission ID: ${escapeHtml(submissionId)} &middot; Received: ${receivedAt}
  </p>
</div>`;

      const messageLines = [`Service: ${serviceLabel}`];
      if (body.topic) {
        messageLines.push(`Topic: ${body.topic}`);
      }
      messageLines.push("", body.message);
      const formattedMessage = messageLines.join("\n");

      const sendLeadEmail = async () => {
        try {
          const result = await mailer.sendEmail({
            to: MICHAEL_EMAIL,
            subject,
            text,
            html,
          });
          return result && typeof result === "object"
            ? result
            : { ok: false, error: "invalid mailer response" };
        } catch (err) {
          const error = err && err.message ? err.message : String(err);
          log.error({ submissionId, err: error }, "lead email failed");
          return { ok: false, error };
        }
      };

      const [emailRes, clioRes] = await Promise.all([
        sendLeadEmail(),
        submitClioGrowSafely({
          log,
          submissionId,
          firstName: body.firstName,
          lastName: body.lastName,
          email: body.email,
          phone: body.phone,
          message: formattedMessage,
          referringUrl,
          source: "Website Assistant",
        }),
        chatSharepointSync
          ? syncPipelineSafely(
              () =>
                pipelineSync.syncChatLead({
                  submissionId,
                  firstName: body.firstName,
                  lastName: body.lastName,
                  email: body.email,
                  phone: body.phone,
                  service: serviceLabel,
                  topic: body.topic,
                }),
              `Chat lead ${submissionId}`,
              body.email,
            )
          : Promise.resolve(null),
      ]);

      const emailOk = Boolean(emailRes && emailRes.ok);
      const clioDelivered = Boolean(clioRes && clioRes.ok && !clioRes.skipped);

      if (!clioRes.ok && emailOk) {
        const who = body.email
          ? `Chat lead ${submissionId} <${body.email}>`
          : `Chat lead ${submissionId}`;
        await sendClioGrowFailureAlert({
          log,
          submissionId,
          who,
          firstName: body.firstName,
          lastName: body.lastName,
          email: body.email,
          phone: body.phone,
          serviceLabel,
          status: clioRes.status,
          error: clioRes.error,
          notificationSent: emailOk,
        });
      }

      if (!emailOk && !clioDelivered) {
        log.error({ submissionId }, "all chat lead delivery targets failed");
        return res.status(502).json({ error: "Delivery failed" });
      }

      return res.json({ ok: true, submissionId });
    } catch (err) {
      log.error({ err: err.message }, "handler error");
      if (!res.headersSent) {
        return res.status(500).json({ error: "Internal server error" });
      }
    }
  });

  // Terminal JSON error handler (Express 5 forwards rejected async errors).
  app.use((err, req, res, next) => {
    logger.error(
      { scope: "http", err: err && err.message ? err.message : String(err) },
      "unhandled request error",
    );
    if (res.headersSent) return next(err);
    return res.status(err.status || err.statusCode || 500).json({
      error: "Internal server error",
    });
  });

  return app;
}

// ---------------------------------------------------------------------------
// Start (only when run directly — `require("./server")` from tests does not
// bind a port)
// ---------------------------------------------------------------------------
if (require.main === module) {
  const app = createApp();
  let clioTimer = null;
  const server = app.listen(PORT, () => {
    logger.info(
      {
        scope: "server",
        port: PORT,
        notificationsTo: MICHAEL_EMAIL,
        calendlySigning: Boolean(CALENDLY_SIGNING_KEY),
        leadAck: LEAD_ACK_ENABLED,
        downstream: Boolean(DOWNSTREAM_URL),
        clioGrow: Boolean(CLIO_GROW_INBOX_TOKEN),
        jotform: Boolean(JOTFORM_WEBHOOK_SECRET),
        chatSharepointSync: CHAT_SHAREPOINT_SYNC,
        approvals: APPROVALS_CONFIGURED,
        declines: DECLINES_CONFIGURED,
        declineEmail: DECLINES_CONFIGURED && DECLINE_EMAIL_ENABLED,
        dailyDigest: Boolean(
          DAILY_DIGEST_ENABLED && SHAREPOINT_ACTIVITY_LIST_ID,
        ),
        clientNudges: Boolean(
          CLIENT_NUDGES_ENABLED && SHAREPOINT_ACTIVITY_LIST_ID,
        ),
        ssnForm: Boolean(safeHttpsUrl(INTAKE_SSN_FORM_URL)),
        intakeWebhook: app.locals.intakeWebhookRegistered,
        feeAgreementDrafts: Boolean(
          FEE_AGREEMENT_DRAFTS_ENABLED &&
          FEE_AGREEMENT_TEMPLATE_SINGLE &&
          FEE_AGREEMENT_TEMPLATE_JOINT,
        ),
        feeAgreementPage: app.locals.feeAgreementPageRegistered,
        clientFolders: CLIENT_FOLDERS_ENABLED,
        clio: Boolean(app.locals.clio),
        clioSetup: CLIO_SETUP_MODE,
      },
      "listening",
    );

    if (
      FEE_AGREEMENT_PAGE_PASSWORD &&
      FEE_AGREEMENT_PAGE_PASSWORD.length < feeAgreementPage.MIN_PASSWORD_LENGTH
    ) {
      logger.warn(
        { scope: "server", minLength: feeAgreementPage.MIN_PASSWORD_LENGTH },
        "FEE_AGREEMENT_PAGE_PASSWORD is too short, so /fee-agreement is off",
      );
    }

    // Clio webhooks: created or renewed now, then every 12 hours (renewal
    // happens within 48h of the 30-day expiry). Run after listen, because
    // creating a webhook makes Clio call /webhooks/clio straight away.
    // Each run then re-checks the bills the sync recorded as paid, because
    // Clio sends no webhook for some reversals (a deleted payment).
    if (app.locals.clio) {
      const clioLog = logger.child({ scope: "clio-webhooks" });
      const syncLog = logger.child({ scope: "clio" });
      const ensureClio = () =>
        app.locals.clio.webhooks
          .ensure()
          .then((results) => clioLog.info({ results }, "ensured"))
          .catch((err) => clioLog.error({ err: err.message }, "ensure failed"))
          .then(() => app.locals.clio.paymentSync.reconcile())
          .then((summary) => syncLog.info({ summary }, "reconciled"))
          .catch((err) =>
            syncLog.error({ err: err.message }, "reconcile failed"),
          );
      ensureClio();
      clioTimer = setInterval(ensureClio, 12 * 60 * 60 * 1000).unref();
    }

    // APPROVALS_CONFIGURED and DECLINES_CONFIGURED only test that
    // PUBLIC_BASE_URL is non-empty, so a typo in the host reads as configured
    // and every emailed link dies wherever it lands, logging nothing here.
    // Ask the host whether it is us, and say so loudly when it is not.
    if (APPROVALS_CONFIGURED || DECLINES_CONFIGURED) {
      const baseUrlLog = logger.child({ scope: "public-base-url" });
      // Nothing awaits this, so an unhandled rejection would take the process
      // down and turn a diagnostic into an outage.
      verifyPublicBaseUrl({ raw: PUBLIC_BASE_URL, log: baseUrlLog }).catch(
        (err) => {
          baseUrlLog.error({ err: err.message }, "base URL check failed");
        },
      );
    }

    // The same bug class in two more variables (issue #225): checked only for
    // non-emptiness, then used to build something a human clicks. Shape checks
    // only — neither host can be asked "are you ours" — and log-only, so a
    // wrong value is visible here rather than in front of a client.
    reportEnvUrls({
      intakeFormUrl: INTAKE_FORM_URL,
      inviteEnabled: INTAKE_INVITE_ENABLED,
      calendlyEventTypeUri: CALENDLY_EVENT_TYPE_URI,
      log: logger.child({ scope: "env-urls" }),
    });
  });

  let digestHandle = null;
  if (DAILY_DIGEST_ENABLED) {
    if (!SHAREPOINT_ACTIVITY_LIST_ID) {
      logger.warn(
        { scope: "daily-digest" },
        "daily digest disabled (set SHAREPOINT_ACTIVITY_LIST_ID for restart-safe dedupe)",
      );
    } else {
      const graphClient = createGraphClient();
      const approveTokens = APPROVALS_CONFIGURED
        ? createApprovalTokens({ secret: APPROVAL_SIGNING_SECRET })
        : null;
      const declineTokens = DECLINES_CONFIGURED
        ? createApprovalTokens({
            secret: APPROVAL_SIGNING_SECRET,
            action: "decline",
          })
        : null;
      const digest = createDailyDigest({
        sharepointClient: createSharepointClient({ graphClient }),
        activityClient: createPipelineActivityClient({ graphClient }),
        mailer: buildDefaultMailer(),
        to: MICHAEL_EMAIL,
        timeZone: DAILY_DIGEST_TIMEZONE,
        sendTime: DAILY_DIGEST_TIME,
        sendWhenEmpty: DAILY_DIGEST_SEND_WHEN_EMPTY,
        buildApproveUrl: approveTokens
          ? (id) =>
              buildApprovalUrl(PUBLIC_BASE_URL, id, approveTokens.sign(id))
          : null,
        buildDeclineUrl: declineTokens
          ? (id) => buildDeclineUrl(PUBLIC_BASE_URL, id, declineTokens.sign(id))
          : null,
      });
      digestHandle = digest.start();
    }
  }

  let nudgesHandle = null;
  if (CLIENT_NUDGES_ENABLED) {
    if (!SHAREPOINT_ACTIVITY_LIST_ID) {
      logger.warn(
        { scope: "client-nudges" },
        "client reminders disabled (set SHAREPOINT_ACTIVITY_LIST_ID, their send-once record)",
      );
    } else {
      const graphClient = createGraphClient();
      const nudges = createClientNudges({
        sharepointClient: createSharepointClient({ graphClient }),
        activityClient: createPipelineActivityClient({ graphClient }),
        mailer: buildDefaultMailer(),
        alertTo: MICHAEL_EMAIL,
        calendly:
          CALENDLY_API_TOKEN && CALENDLY_EVENT_TYPE_URI
            ? createCalendlyClient({
                token: CALENDLY_API_TOKEN,
                eventTypeUri: CALENDLY_EVENT_TYPE_URI,
              })
            : null,
        bookingTokens: buildDefaultBookingTokens(),
        intakeInvite: { formUrl: INTAKE_FORM_URL, tokens: INTAKE_TOKENS },
        itemLock: PIPELINE_ITEM_LOCK,
        timeZone: DAILY_DIGEST_TIMEZONE,
        sendTime: CLIENT_NUDGES_TIME,
      });
      logger.info(
        { scope: "client-nudges", ...nudges.kindsEnabled },
        "client reminders on",
      );
      nudgesHandle = nudges.start();
    }
  }

  // Flow E subscription bootstrap: ensure immediately on boot (an interval
  // alone can miss a lapse across Railway restarts), then re-check every
  // 12 hours — renewals trigger when a subscription is within 48h of
  // expiry, far inside the ~30-day window.
  let subscriptionTimer = null;
  if (GRAPH_NOTIFICATION_URL && GRAPH_CLIENT_STATE) {
    const subscriptions = createSubscriptionsClient();
    const ensure = () =>
      subscriptions
        .ensureSubscription()
        .then((r) => logger.info({ scope: "subscriptions", ...r }, "ensured"))
        .catch((err) =>
          logger.error(
            { scope: "subscriptions", err: err.message },
            "ensure failed",
          ),
        );
    ensure();
    subscriptionTimer = setInterval(ensure, 12 * 60 * 60 * 1000).unref();
  } else {
    logger.info(
      { scope: "server" },
      "graph pipeline notifications disabled (set GRAPH_NOTIFICATION_URL and GRAPH_SUBSCRIPTION_CLIENT_STATE)",
    );
  }

  let shuttingDown = false;
  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ scope: "server", signal }, "shutting down");
    if (digestHandle) digestHandle.stop();
    if (nudgesHandle) nudgesHandle.stop();
    if (subscriptionTimer) clearInterval(subscriptionTimer);
    if (clioTimer) clearInterval(clioTimer);
    await new Promise((resolve) => server.close(resolve));
    await app.locals.drainInFlight(10_000);
    if (typeof logger.flush === "function") logger.flush();
    process.exit(0);
  }
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

module.exports = { createApp };
