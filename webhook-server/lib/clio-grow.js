"use strict";

const { logger: defaultLogger } = require("./logger");

const DEFAULT_ENDPOINT_URL = "https://grow.clio.com/inbox_leads";
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_RETRY_DELAY_MS = 500;
const MAX_RETRIES = 2;
const RETRYABLE_STATUSES = new Set([429, 502, 503, 504]);

function scrubToken(text, token) {
  const raw = String(text || "");
  if (!token) return raw;
  return raw.split(token).join("[redacted]");
}

function sleep(ms) {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildNetworkError(caught, token) {
  const isTimeout =
    caught && (caught.name === "TimeoutError" || caught.name === "AbortError");
  const status =
    caught && typeof caught.status === "number"
      ? caught.status
      : isTimeout
        ? 504
        : 502;
  const detail = scrubToken(
    caught && caught.message
      ? caught.message
      : String(caught || "Unknown error"),
    token,
  );
  const err = new Error(`Clio Grow request failed: ${detail}`);
  err.status = status;
  return err;
}

function buildHttpError(status, bodyText, token) {
  const detail = scrubToken(bodyText, token).trim();
  const suffix = detail ? `: ${detail}` : "";
  const err = new Error(`Clio Grow request failed (${status})${suffix}`);
  err.status = status;
  return err;
}

/**
 * Create a Clio Grow Lead Inbox client for submitting leads server-to-server.
 */
function createClioGrowClient({
  inboxToken = process.env.CLIO_GROW_INBOX_TOKEN || "",
  endpointUrl = DEFAULT_ENDPOINT_URL,
  fetchImpl = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  retryDelayMs = DEFAULT_RETRY_DELAY_MS,
  logger = defaultLogger,
} = {}) {
  const log = logger.child({ scope: "clio-grow" });
  const token = typeof inboxToken === "string" ? inboxToken.trim() : "";

  function logAndThrow(err, startedAt, attempts, errorType) {
    log.error(
      {
        status: err.status,
        durationMs: Date.now() - startedAt,
        attempts,
        errorType,
      },
      "Clio Grow submission failed",
    );
    throw err;
  }

  async function submitLead({
    firstName,
    lastName,
    email,
    phone,
    message,
    referringUrl,
    source,
  } = {}) {
    if (!token) {
      log.debug("Clio Grow submission skipped: inbox token not configured");
      return { ok: true, skipped: true };
    }

    const startedAt = Date.now();
    const payload = {
      inbox_lead_token: token,
      inbox_lead: {
        from_first: firstName || "",
        from_last: lastName || "",
        from_email: email || "",
        from_phone: phone || "",
        from_message: message || "",
        referring_url: referringUrl || "",
        from_source: source || "",
      },
    };
    const serializedBody = JSON.stringify(payload);

    for (let attempt = 0; ; attempt += 1) {
      let res;
      try {
        res = await fetchImpl(endpointUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: serializedBody,
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (caught) {
        if (attempt < MAX_RETRIES) {
          const delayMs = retryDelayMs * (attempt + 1);
          log.warn(
            { attempt: attempt + 1, delayMs },
            "Clio Grow network error; retrying",
          );
          await sleep(delayMs);
          continue;
        }

        const err = buildNetworkError(caught, token);
        logAndThrow(
          err,
          startedAt,
          attempt + 1,
          err.status === 504 ? "timeout" : "network",
        );
      }

      if (res.ok) {
        log.info(
          {
            status: res.status,
            durationMs: Date.now() - startedAt,
            attempts: attempt + 1,
          },
          "Clio Grow lead submitted",
        );
        return { ok: true, status: res.status };
      }

      if (RETRYABLE_STATUSES.has(res.status) && attempt < MAX_RETRIES) {
        const delayMs = retryDelayMs * (attempt + 1);
        log.warn(
          { status: res.status, attempt: attempt + 1, delayMs },
          "Clio Grow transient failure; retrying",
        );
        await sleep(delayMs);
        continue;
      }

      const bodyText = res.text ? await res.text().catch(() => "") : "";
      logAndThrow(
        buildHttpError(res.status, bodyText, token),
        startedAt,
        attempt + 1,
        "http",
      );
    }
  }

  return { submitLead };
}

module.exports = { createClioGrowClient };
