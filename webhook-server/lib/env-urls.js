"use strict";

// Two more URL-shaped environment variables that were checked only for
// non-emptiness, which is the bug class issue #225 recorded: a value read from
// the environment, tested for truthiness, then used to build something a human
// eventually clicks. A typo that is still a valid URL passes, and the failure
// surfaces only when someone finds a dead link.
//
// lib/public-base-url.js handles the serious instance and can settle it by
// asking the host "are you this service". Neither variable here can be
// resolved that way — one points at Jotform, the other at Calendly's API — so
// these are shape checks only, run at boot so an operator sees them before a
// client does.
//
// Deliberately log-only. Nothing here disables a feature, for the same reason
// public-base-url.js does not: a guard that silently switches off a working
// invite is the same failure mode reversed, with nobody watching.

const { formIdFromUrl } = require("./jotform");

// From the repo rather than memory: public/ links form.jotform.com and
// submit.jotform.com. Off-list only warns, because Jotform serves other
// domains and a miss should cost one log line, not a false alarm.
const JOTFORM_HOSTS = new Set(["form.jotform.com", "submit.jotform.com"]);

const CALENDLY_API_HOST = "api.calendly.com";

function parseHttps(raw) {
  const value = String(raw ?? "").trim();
  if (!value) return { ok: false, reason: "unset" };
  let url;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, reason: "not-a-url" };
  }
  if (url.protocol !== "https:") return { ok: false, reason: "not-https" };
  return { ok: true, url };
}

// INTAKE_FORM_URL has two consumers, which is why this does not depend on
// INTAKE_INVITE_ENABLED. The invite links it, and POST /webhooks/jotform-intake
// takes its expected form id from it (server.js, via formIdFromUrl) — so the
// receipt route is live even while the invite is off, and a bad value breaks
// the route whether or not Michael has approved the email copy yet.
function checkIntakeFormUrl(raw, { inviteEnabled = false } = {}) {
  const parsed = parseHttps(raw);
  if (!parsed.ok) {
    // Unset is normal unless the invite is on: it leaves the receipt route
    // unregistered, which server.js documents as the intended off state.
    if (parsed.reason === "unset") {
      return inviteEnabled
        ? { level: "error", reason: "unset-while-invite-enabled" }
        : { level: "ok", reason: "unset" };
    }
    return { level: "error", reason: parsed.reason };
  }

  // The core check, and deliberately the service's own contract rather than a
  // new heuristic beside it: if formIdFromUrl yields nothing, the receipt
  // route has no id to compare a submission against and rejects every one.
  const formId = formIdFromUrl(parsed.url.href);
  if (!formId) {
    return { level: "error", reason: "no-form-id", host: parsed.url.host };
  }

  if (!JOTFORM_HOSTS.has(parsed.url.host)) {
    return {
      level: "warn",
      reason: "unexpected-host",
      host: parsed.url.host,
      formId,
    };
  }

  return { level: "ok", reason: "valid", host: parsed.url.host, formId };
}

// The realistic mistake is pasting the public scheduling link
// (https://calendly.com/<user>/<slug>) instead of the API resource URI. That
// is a perfectly good URL, so only the host and path shape catch it.
//
// The id segment is not pattern-matched beyond being present: Calendly's ids
// are opaque, and the fixtures in this repo use short ones, so a UUID regex
// would reject the real production value.
function checkCalendlyEventTypeUri(raw) {
  const parsed = parseHttps(raw);
  if (!parsed.ok) {
    // Unset means the approval feature is simply off; APPROVALS_CONFIGURED
    // already gates on it, and server.js reports that in the boot log.
    if (parsed.reason === "unset") return { level: "ok", reason: "unset" };
    return { level: "error", reason: parsed.reason };
  }

  if (parsed.url.host !== CALENDLY_API_HOST) {
    return { level: "error", reason: "wrong-host", host: parsed.url.host };
  }

  const segments = parsed.url.pathname.split("/").filter(Boolean);
  if (segments.length !== 2 || segments[0] !== "event_types") {
    return {
      level: "error",
      reason: "not-an-event-type-uri",
      host: parsed.url.host,
    };
  }

  return { level: "ok", reason: "valid", host: parsed.url.host };
}

// Logs the host and the reason, never the value itself. The keys avoid the
// literal names lib/logger.js redacts, or the diagnostic would arrive as
// [redacted] and tell the operator nothing.
function reportEnvUrls({
  intakeFormUrl,
  inviteEnabled = false,
  calendlyEventTypeUri,
  log,
}) {
  const intake = checkIntakeFormUrl(intakeFormUrl, { inviteEnabled });
  if (intake.level === "error") {
    log.error(
      { variable: "INTAKE_FORM_URL", reason: intake.reason, host: intake.host },
      "INTAKE_FORM_URL is unusable; the questionnaire receipt route cannot match a submission, and any invite sent carries a dead link",
    );
  } else if (intake.level === "warn") {
    log.warn(
      { variable: "INTAKE_FORM_URL", reason: intake.reason, host: intake.host },
      "INTAKE_FORM_URL is not on a known Jotform host; check it is the questionnaire link",
    );
  } else {
    log.info(
      {
        variable: "INTAKE_FORM_URL",
        reason: intake.reason,
        host: intake.host,
        formId: intake.formId,
      },
      "INTAKE_FORM_URL checked",
    );
  }

  const calendly = checkCalendlyEventTypeUri(calendlyEventTypeUri);
  if (calendly.level === "error") {
    log.error(
      {
        variable: "CALENDLY_EVENT_TYPE_URI",
        reason: calendly.reason,
        host: calendly.host,
      },
      "CALENDLY_EVENT_TYPE_URI is not an api.calendly.com event type URI; approving a request will fail when Michael clicks",
    );
  } else {
    log.info(
      {
        variable: "CALENDLY_EVENT_TYPE_URI",
        reason: calendly.reason,
        host: calendly.host,
      },
      "CALENDLY_EVENT_TYPE_URI checked",
    );
  }

  return { intake, calendly };
}

module.exports = {
  JOTFORM_HOSTS,
  CALENDLY_API_HOST,
  checkIntakeFormUrl,
  checkCalendlyEventTypeUri,
  reportEnvUrls,
};
