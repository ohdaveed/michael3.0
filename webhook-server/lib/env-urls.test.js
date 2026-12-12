"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  JOTFORM_HOSTS,
  checkIntakeFormUrl,
  checkCalendlyEventTypeUri,
  reportEnvUrls,
} = require("./env-urls");
const { formIdFromUrl } = require("./jotform");

// The id in lib/jotform.test.js, which is the link that actually changed once.
const QUESTIONNAIRE = "https://form.jotform.com/263405479823060";

function fakeLog() {
  const calls = { error: [], warn: [], info: [] };
  return {
    calls,
    error: (fields, msg) => calls.error.push({ fields, msg }),
    warn: (fields, msg) => calls.warn.push({ fields, msg }),
    info: (fields, msg) => calls.info.push({ fields, msg }),
  };
}

// ---------------------------------------------------------------------------
// INTAKE_FORM_URL
// ---------------------------------------------------------------------------

test("checkIntakeFormUrl accepts the questionnaire link and reports its id", () => {
  const result = checkIntakeFormUrl(QUESTIONNAIRE);
  assert.equal(result.level, "ok");
  assert.equal(result.formId, "263405479823060");
  assert.equal(result.host, "form.jotform.com");
});

test("checkIntakeFormUrl agrees with formIdFromUrl, the contract the route uses", () => {
  // The receipt route compares a posted formID against formIdFromUrl's output.
  // If this check ever accepted a URL that yields no id, it would pass a value
  // that rejects every submission.
  for (const url of [
    QUESTIONNAIRE,
    "https://form.jotform.com/261987912769074",
  ]) {
    const result = checkIntakeFormUrl(url);
    assert.equal(result.level, "ok");
    assert.equal(result.formId, formIdFromUrl(url));
    assert.ok(result.formId, "contract must yield an id");
  }
});

test("checkIntakeFormUrl treats unset as normal while the invite is off", () => {
  // Documented off state: the receipt route stays unregistered.
  for (const raw of [undefined, null, "", "   "]) {
    assert.deepEqual(checkIntakeFormUrl(raw), { level: "ok", reason: "unset" });
  }
});

test("checkIntakeFormUrl errors when unset but the invite is enabled", () => {
  assert.deepEqual(checkIntakeFormUrl("", { inviteEnabled: true }), {
    level: "error",
    reason: "unset-while-invite-enabled",
  });
});

test("checkIntakeFormUrl runs even when the invite is disabled", () => {
  // INTAKE_INVITE_ENABLED is documented as "leave unset until the
  // questionnaire email copy is approved", so it is likely off in production
  // while POST /webhooks/jotform-intake is live. Gating on it would mean this
  // check never ran where it matters.
  const result = checkIntakeFormUrl("https://form.jotform.com/nodigits", {
    inviteEnabled: false,
  });
  assert.equal(result.level, "error");
  assert.equal(result.reason, "no-form-id");
});

test("checkIntakeFormUrl rejects a value that cannot be a form link", () => {
  assert.equal(
    checkIntakeFormUrl("form.jotform.com/263405479823060").reason,
    "not-a-url",
  );
  assert.equal(checkIntakeFormUrl("not a url").reason, "not-a-url");
  assert.equal(
    checkIntakeFormUrl("http://form.jotform.com/263405479823060").reason,
    "not-https",
  );
});

test("checkIntakeFormUrl only warns on an unknown host, because off-list is not proof of error", () => {
  // Jotform serves other domains; a miss here should cost a log line rather
  // than raise a false alarm against a working link.
  const result = checkIntakeFormUrl("https://eu.jotform.com/263405479823060");
  assert.equal(result.level, "warn");
  assert.equal(result.reason, "unexpected-host");
  assert.equal(result.formId, "263405479823060");
});

test("the known-host list comes from what the site actually links", () => {
  assert.ok(JOTFORM_HOSTS.has("form.jotform.com"));
  assert.ok(JOTFORM_HOSTS.has("submit.jotform.com"));
});

// ---------------------------------------------------------------------------
// CALENDLY_EVENT_TYPE_URI
// ---------------------------------------------------------------------------

test("checkCalendlyEventTypeUri accepts an api.calendly.com event type", () => {
  // Short opaque id, matching this repo's own fixtures — not a UUID.
  const result = checkCalendlyEventTypeUri(
    "https://api.calendly.com/event_types/ET1",
  );
  assert.equal(result.level, "ok");
  assert.equal(result.host, "api.calendly.com");
});

test("checkCalendlyEventTypeUri does not require a UUID", () => {
  // A stricter pattern would reject the real production value.
  for (const id of [
    "ET1",
    "AAAAAAAAAAAAAAAA",
    "01234567-89ab-cdef-0123-456789abcdef",
  ]) {
    assert.equal(
      checkCalendlyEventTypeUri(`https://api.calendly.com/event_types/${id}`)
        .level,
      "ok",
      `${id} should be accepted`,
    );
  }
});

test("checkCalendlyEventTypeUri rejects the public scheduling link", () => {
  // The mistake people actually make: pasting the booking page instead of the
  // API resource. A perfectly valid URL, so only host and path shape catch it.
  const result = checkCalendlyEventTypeUri(
    "https://calendly.com/michael-lehr/consultation",
  );
  assert.equal(result.level, "error");
  assert.equal(result.reason, "wrong-host");
  assert.equal(result.host, "calendly.com");
});

test("checkCalendlyEventTypeUri rejects an api.calendly.com URL of the wrong shape", () => {
  for (const u of [
    "https://api.calendly.com/scheduled_events/ET1",
    "https://api.calendly.com/event_types",
    "https://api.calendly.com/event_types/ET1/availability",
  ]) {
    const result = checkCalendlyEventTypeUri(u);
    assert.equal(result.level, "error", `${u} should be rejected`);
  }
});

test("checkCalendlyEventTypeUri treats unset as approvals simply being off", () => {
  assert.deepEqual(checkCalendlyEventTypeUri(""), {
    level: "ok",
    reason: "unset",
  });
});

// ---------------------------------------------------------------------------
// reportEnvUrls
// ---------------------------------------------------------------------------

test("reportEnvUrls logs one info line per variable when both are good", () => {
  const log = fakeLog();
  reportEnvUrls({
    intakeFormUrl: QUESTIONNAIRE,
    calendlyEventTypeUri: "https://api.calendly.com/event_types/ET1",
    log,
  });
  assert.equal(log.calls.error.length, 0);
  assert.equal(log.calls.warn.length, 0);
  assert.equal(log.calls.info.length, 2);
});

test("reportEnvUrls never logs the value itself, only host and reason", () => {
  const log = fakeLog();
  reportEnvUrls({
    intakeFormUrl: "https://calendly.com/oops/not-a-form",
    calendlyEventTypeUri: "https://calendly.com/michael-lehr/consultation",
    log,
  });
  const everyLine = [...log.calls.error, ...log.calls.warn, ...log.calls.info];
  for (const line of everyLine) {
    const serialised = JSON.stringify(line.fields);
    assert.ok(
      !serialised.includes("michael-lehr") &&
        !serialised.includes("not-a-form"),
      `leaked the value: ${serialised}`,
    );
  }
});

test("reportEnvUrls logs under keys the redactor does not censor", () => {
  // lib/logger.js redacts by literal key name. A diagnostic logged under one
  // of those would arrive as [redacted] and tell the operator nothing.
  const redacted = new Set([
    "email",
    "name",
    "firstName",
    "lastName",
    "phone",
    "message",
    "subject",
    "spouseName",
  ]);
  const log = fakeLog();
  reportEnvUrls({
    intakeFormUrl: "nonsense",
    calendlyEventTypeUri: "nonsense",
    log,
  });
  const everyLine = [...log.calls.error, ...log.calls.warn, ...log.calls.info];
  assert.ok(everyLine.length > 0);
  for (const line of everyLine) {
    for (const key of Object.keys(line.fields)) {
      assert.ok(!redacted.has(key), `"${key}" would be redacted in the log`);
    }
  }
});

test("reportEnvUrls does not throw on absent values", () => {
  const log = fakeLog();
  assert.doesNotThrow(() => reportEnvUrls({ log }));
  assert.equal(log.calls.error.length, 0);
});
