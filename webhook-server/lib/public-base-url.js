"use strict";

// PUBLIC_BASE_URL is the origin baked into the Approve and Decline links
// emailed to Michael, and into the daily digest's links. Nothing in the
// request path reads it, so a wrong value cannot announce itself: the link is
// built, the email sends, and the click lands on whatever answers at that
// host.
//
// That is not hypothetical. The variable was once set to the Railway host with
// one hyphen missing, so every link Michael received resolved to Railway's
// edge rather than to this service. Railway answered
// {"status":"error","code":404,"message":"Application not found"} and nothing
// appeared in our logs, because the request never reached us. The boot log
// reported approvals=true the whole time, since APPROVALS_CONFIGURED only
// tests that the variable is non-empty — which a typo satisfies.
//
// Hence two checks, because one is not enough. validatePublicBaseUrl rejects a
// value that cannot be an origin at all. checkServesThisService asks the host
// whether it is us, which is the only way to catch a typo that is still a
// perfectly valid URL.

// Must match the service name the health route reports in server.js. The two
// cannot share a constant without server.js importing this module at the
// route, so public-base-url.test.js fails if they ever drift apart.
const SERVICE_NAME = "lehr-law-webhook-server";

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

function isLocal(url) {
  return LOCAL_HOSTNAMES.has(url.hostname);
}

// Returns { ok: true, origin } or { ok: false, reason }. The origin is
// normalised, so a trailing slash in the variable cannot produce a link with a
// doubled one.
function validatePublicBaseUrl(raw) {
  const value = String(raw ?? "").trim();
  if (!value) return { ok: false, reason: "unset" };

  let url;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, reason: "not-a-url" };
  }

  // Plain http is allowed only for local development; a production link over
  // http would expose the signed token to anyone on the path.
  if (
    url.protocol !== "https:" &&
    !(url.protocol === "http:" && isLocal(url))
  ) {
    return { ok: false, reason: "not-https" };
  }
  if (url.username || url.password)
    return { ok: false, reason: "has-credentials" };
  // Anything beyond the bare origin would be duplicated into every built link,
  // because buildActionUrl appends "/approve/<id>" to this value.
  if (url.pathname !== "/") return { ok: false, reason: "has-path" };
  if (url.search) return { ok: false, reason: "has-query" };
  if (url.hash) return { ok: false, reason: "has-fragment" };

  return { ok: true, origin: url.origin };
}

async function probeOnce({ origin, fetchImpl, serviceName, timeoutMs }) {
  let res;
  try {
    res = await fetchImpl(`${origin}/`, {
      method: "GET",
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    return { ok: false, reason: "unreachable", err: err.message };
  }
  if (!res.ok) return { ok: false, reason: "status", status: res.status };

  let body;
  try {
    body = await res.json();
  } catch {
    return { ok: false, reason: "not-json", status: res.status };
  }
  // The status check above already catches the incident that prompted this
  // module: Railway's "Application not found" is a 404. This one catches the
  // case status cannot — a host that answers 200 and simply is not us, such as
  // a parked domain, a different Railway service, or a proxy in front of the
  // wrong app.
  if (!body || body.service !== serviceName) {
    return {
      ok: false,
      reason: "other-service",
      status: res.status,
      service: body && typeof body.service === "string" ? body.service : null,
    };
  }
  return { ok: true, status: res.status };
}

// Retries because this runs seconds after the container starts, and Railway's
// edge can take a moment to route to a freshly booted instance. A retry here
// costs a few seconds at boot; a false alarm would train whoever reads the log
// to ignore it.
async function checkServesThisService({
  origin,
  fetchImpl = fetch,
  serviceName = SERVICE_NAME,
  timeoutMs = 5000,
  attempts = 3,
  delayMs = 2000,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  let last = { ok: false, reason: "unreachable" };
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt > 0) await sleep(delayMs);
    last = await probeOnce({ origin, fetchImpl, serviceName, timeoutMs });
    if (last.ok) return last;
  }
  return last;
}

// What server.js calls at boot. Deliberately does not throw and does not
// disable approvals: Railway probes "/" continuously, so exiting here would
// turn a bad link into an outage. The point is that the failure is visible.
async function verifyPublicBaseUrl({ raw, log, ...options }) {
  const shape = validatePublicBaseUrl(raw);
  if (!shape.ok) {
    log.error(
      { reason: shape.reason },
      "PUBLIC_BASE_URL is not a usable origin; Approve and Decline links cannot work",
    );
    return { ok: false, reason: shape.reason };
  }

  const reached = await checkServesThisService({
    origin: shape.origin,
    ...options,
  });
  if (!reached.ok) {
    log.error(
      {
        reason: reached.reason,
        status: reached.status,
        service: reached.service,
        origin: shape.origin,
        err: reached.err,
      },
      "PUBLIC_BASE_URL does not serve this service; every Approve and Decline link emailed to Michael will fail where it lands",
    );
    return { ok: false, reason: reached.reason, origin: shape.origin };
  }

  log.info({ origin: shape.origin }, "PUBLIC_BASE_URL serves this service");
  return { ok: true, origin: shape.origin };
}

module.exports = {
  SERVICE_NAME,
  validatePublicBaseUrl,
  checkServesThisService,
  verifyPublicBaseUrl,
};
