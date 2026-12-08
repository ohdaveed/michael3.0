"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  SERVICE_NAME,
  validatePublicBaseUrl,
  checkServesThisService,
  verifyPublicBaseUrl,
} = require("./public-base-url");

const LIVE = "https://webhook-server-production-a5dd89ec.up.railway.app";

function fakeLog() {
  const calls = { error: [], info: [] };
  return {
    calls,
    error: (fields, msg) => calls.error.push({ fields, msg }),
    info: (fields, msg) => calls.info.push({ fields, msg }),
  };
}

function jsonResponse(status, body, { text = false } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (text) throw new SyntaxError("Unexpected token");
      return body;
    },
  };
}

// ---------------------------------------------------------------------------
// validatePublicBaseUrl
// ---------------------------------------------------------------------------

test("validatePublicBaseUrl accepts the live origin", () => {
  assert.deepEqual(validatePublicBaseUrl(LIVE), { ok: true, origin: LIVE });
});

test("validatePublicBaseUrl normalises a trailing slash", () => {
  // Otherwise buildActionUrl would produce "…app//approve/1". It strips
  // trailing slashes itself, but normalising here keeps the logged origin
  // identical to the one actually used.
  assert.deepEqual(validatePublicBaseUrl(`${LIVE}/`), {
    ok: true,
    origin: LIVE,
  });
});

test("validatePublicBaseUrl trims surrounding whitespace", () => {
  assert.deepEqual(validatePublicBaseUrl(`  ${LIVE}  `), {
    ok: true,
    origin: LIVE,
  });
});

test("validatePublicBaseUrl rejects an unset or blank value", () => {
  for (const raw of [undefined, null, "", "   "]) {
    assert.deepEqual(validatePublicBaseUrl(raw), {
      ok: false,
      reason: "unset",
    });
  }
});

test("validatePublicBaseUrl rejects a value that is not a URL", () => {
  for (const raw of [
    "webhook-server.up.railway.app",
    "not a url",
    "/approve",
  ]) {
    assert.deepEqual(validatePublicBaseUrl(raw), {
      ok: false,
      reason: "not-a-url",
    });
  }
});

test("validatePublicBaseUrl rejects plain http on a remote host", () => {
  // A signed approval token in a URL over http is readable by anyone on the
  // path, and the token is the only thing guarding the route.
  assert.deepEqual(validatePublicBaseUrl("http://example.up.railway.app"), {
    ok: false,
    reason: "not-https",
  });
});

test("validatePublicBaseUrl allows http on localhost for development", () => {
  for (const raw of ["http://localhost:8080", "http://127.0.0.1:8080"]) {
    const result = validatePublicBaseUrl(raw);
    assert.equal(result.ok, true, `${raw} should be allowed`);
  }
});

test("validatePublicBaseUrl rejects a non-http protocol", () => {
  assert.deepEqual(validatePublicBaseUrl("ftp://example.com"), {
    ok: false,
    reason: "not-https",
  });
});

test("validatePublicBaseUrl rejects embedded credentials", () => {
  assert.deepEqual(validatePublicBaseUrl("https://user:pw@example.com"), {
    ok: false,
    reason: "has-credentials",
  });
});

test("validatePublicBaseUrl rejects anything beyond the bare origin", () => {
  // Each of these would be duplicated into every built link, because
  // buildActionUrl appends "/approve/<id>" to this value.
  assert.deepEqual(validatePublicBaseUrl(`${LIVE}/webhooks`), {
    ok: false,
    reason: "has-path",
  });
  assert.deepEqual(validatePublicBaseUrl(`${LIVE}/?a=1`), {
    ok: false,
    reason: "has-query",
  });
  assert.deepEqual(validatePublicBaseUrl(`${LIVE}/#x`), {
    ok: false,
    reason: "has-fragment",
  });
});

// ---------------------------------------------------------------------------
// checkServesThisService
// ---------------------------------------------------------------------------

test("checkServesThisService accepts a host that reports this service", async () => {
  const result = await checkServesThisService({
    origin: LIVE,
    fetchImpl: async () =>
      jsonResponse(200, { ok: true, service: SERVICE_NAME }),
    attempts: 1,
  });
  assert.deepEqual(result, { ok: true, status: 200 });
});

test("checkServesThisService rejects Railway's Application-not-found page", async () => {
  // The exact regression this module exists for: PUBLIC_BASE_URL pointed at a
  // host missing one hyphen, and Railway's edge answered this.
  const result = await checkServesThisService({
    origin: LIVE,
    fetchImpl: async () =>
      jsonResponse(404, {
        status: "error",
        code: 404,
        message: "Application not found",
        request_id: "ud0b4Qb1R6iwYNrDljLL4A",
      }),
    attempts: 1,
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "status");
  assert.equal(result.status, 404);
});

test("checkServesThisService rejects a host that answers 200 but is not us", async () => {
  const result = await checkServesThisService({
    origin: LIVE,
    fetchImpl: async () => jsonResponse(200, { ok: true, service: "some-app" }),
    attempts: 1,
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "other-service");
  assert.equal(result.service, "some-app");
});

test("checkServesThisService rejects a 200 that is not JSON", async () => {
  const result = await checkServesThisService({
    origin: LIVE,
    fetchImpl: async () => jsonResponse(200, null, { text: true }),
    attempts: 1,
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "not-json");
});

test("checkServesThisService reports an unreachable host", async () => {
  const result = await checkServesThisService({
    origin: LIVE,
    fetchImpl: async () => {
      throw new TypeError("fetch failed");
    },
    attempts: 1,
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "unreachable");
  assert.equal(result.err, "fetch failed");
});

test("checkServesThisService retries past a cold edge and then succeeds", async () => {
  // Railway can take a moment to route to a freshly booted container, so a
  // single failed probe at boot must not be reported as a bad URL.
  let calls = 0;
  const slept = [];
  const result = await checkServesThisService({
    origin: LIVE,
    fetchImpl: async () => {
      calls += 1;
      if (calls < 3) throw new TypeError("fetch failed");
      return jsonResponse(200, { ok: true, service: SERVICE_NAME });
    },
    attempts: 3,
    delayMs: 2000,
    sleep: async (ms) => slept.push(ms),
  });
  assert.equal(result.ok, true);
  assert.equal(calls, 3);
  assert.deepEqual(
    slept,
    [2000, 2000],
    "waits between attempts, not before the first",
  );
});

test("checkServesThisService gives up after the last attempt", async () => {
  let calls = 0;
  const result = await checkServesThisService({
    origin: LIVE,
    fetchImpl: async () => {
      calls += 1;
      return jsonResponse(404, { status: "error" });
    },
    attempts: 3,
    sleep: async () => {},
  });
  assert.equal(calls, 3);
  assert.equal(result.ok, false);
  assert.equal(result.status, 404);
});

// ---------------------------------------------------------------------------
// verifyPublicBaseUrl
// ---------------------------------------------------------------------------

test("verifyPublicBaseUrl logs an error and never throws on a bad shape", async () => {
  const log = fakeLog();
  const result = await verifyPublicBaseUrl({ raw: "", log });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "unset");
  assert.equal(log.calls.error.length, 1);
  assert.match(log.calls.error[0].msg, /not a usable origin/);
});

test("verifyPublicBaseUrl does not probe when the shape is already wrong", async () => {
  const log = fakeLog();
  let fetched = false;
  await verifyPublicBaseUrl({
    raw: "not a url",
    log,
    fetchImpl: async () => {
      fetched = true;
      return jsonResponse(200, {});
    },
    attempts: 1,
  });
  assert.equal(fetched, false);
});

test("verifyPublicBaseUrl logs an error when the host is not this service", async () => {
  const log = fakeLog();
  const result = await verifyPublicBaseUrl({
    raw: LIVE,
    log,
    fetchImpl: async () => jsonResponse(404, { status: "error" }),
    attempts: 1,
  });
  assert.equal(result.ok, false);
  assert.equal(log.calls.error.length, 1);
  assert.match(log.calls.error[0].msg, /every Approve and Decline link/);
  assert.equal(log.calls.error[0].fields.origin, LIVE);
  assert.equal(log.calls.error[0].fields.status, 404);
});

test("verifyPublicBaseUrl logs the origin at info when all is well", async () => {
  const log = fakeLog();
  const result = await verifyPublicBaseUrl({
    raw: `${LIVE}/`,
    log,
    fetchImpl: async () =>
      jsonResponse(200, { ok: true, service: SERVICE_NAME }),
    attempts: 1,
  });
  assert.deepEqual(result, { ok: true, origin: LIVE });
  assert.equal(log.calls.error.length, 0);
  assert.equal(log.calls.info.length, 1);
});

test("verifyPublicBaseUrl logs under keys the redactor does not censor", async () => {
  // lib/logger.js redacts "name", "email", "message", "subject" and friends by
  // literal key. A diagnostic logged under one of those would be replaced with
  // [redacted] and the operator would learn nothing.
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
  await verifyPublicBaseUrl({
    raw: LIVE,
    log,
    fetchImpl: async () => jsonResponse(200, { ok: true, service: "some-app" }),
    attempts: 1,
  });
  const keys = Object.keys(log.calls.error[0].fields);
  assert.ok(keys.length > 0);
  for (const key of keys) {
    assert.ok(!redacted.has(key), `"${key}" would be redacted in the log`);
  }
});

// ---------------------------------------------------------------------------
// Cross-file invariant
// ---------------------------------------------------------------------------

// The health route in server.js reports the service name as a literal, and the
// reachability probe compares against it. They cannot share a constant without
// server.js importing this module at the route, so assert they agree. Runs in
// CI, where the whole repo is checked out.
test("SERVICE_NAME matches the name server.js reports at /", () => {
  const source = fs.readFileSync(path.join(__dirname, "../server.js"), "utf8");
  const match = source.match(/service:\s*"([^"]+)"/);
  assert.ok(match, "server.js no longer reports a service name at /");
  assert.equal(SERVICE_NAME, match[1]);
});
