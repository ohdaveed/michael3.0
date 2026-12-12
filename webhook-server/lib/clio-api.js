"use strict";

// Authenticated client for the Clio Manage API v4.
//
// Holds the access token in memory only. It is minted from the long-lived
// refresh token on first use and again whenever Clio answers 401 (an access
// token lasts 30 days, so a long-running process will see that).
//
// Retries follow lib/graph-client.js: a 429 is a refusal, safe to replay for
// any method; a 502/503/504 may have been processed, so it is replayed only
// for idempotent methods. Clio's default limit is 50 requests a minute at peak
// (https://docs.developers.clio.com/api-docs/clio-manage/rate-limits/), far
// above what this service sends.

const { CLIO_HOST, refreshAccessToken } = require("./clio-oauth");

const API_BASE = `${CLIO_HOST}/api/v4`;
const AMBIGUOUS_STATUSES = new Set([502, 503, 504]);
const IDEMPOTENT_METHODS = new Set(["GET", "HEAD", "PUT", "DELETE"]);
const MAX_ATTEMPTS = 3;
const MAX_BACKOFF_MS = 8000;
const MAX_RETRY_AFTER_MS = 60_000;

class ClioApiError extends Error {
  constructor(method, path, status) {
    // Path only, never the body: Clio error bodies can echo record data.
    super(`Clio API ${method} ${path} failed (${status})`);
    this.status = status;
  }
}

function retryDelayMs(header, attempt) {
  const seconds = Number(header);
  if (header !== null && header !== undefined && Number.isFinite(seconds)) {
    return Math.min(Math.max(0, seconds * 1000), MAX_RETRY_AFTER_MS);
  }
  return Math.min(500 * 2 ** attempt, MAX_BACKOFF_MS);
}

function createClioApi({
  clientId = process.env.CLIO_CLIENT_ID,
  clientSecret = process.env.CLIO_CLIENT_SECRET,
  refreshToken = process.env.CLIO_REFRESH_TOKEN,
  fetchImpl = fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  let accessToken = null;
  let refreshing = null;

  // One refresh at a time: two requests failing with 401 together share it.
  function refresh() {
    if (!refreshing) {
      refreshing = refreshAccessToken({
        clientId,
        clientSecret,
        refreshToken,
        fetchImpl,
      })
        .then((body) => {
          accessToken = body.access_token;
          return accessToken;
        })
        .finally(() => {
          refreshing = null;
        });
    }
    return refreshing;
  }

  async function request(method, path, { query, body, headers = {} } = {}) {
    const upper = method.toUpperCase();
    const qs = query ? `?${new URLSearchParams(query)}` : "";
    const url = `${API_BASE}${path}${qs}`;
    let refreshed = false;

    for (let attempt = 0; ; attempt++) {
      const token = accessToken || (await refresh());
      const res = await fetchImpl(url, {
        method: upper,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...headers,
        },
        body: body ? JSON.stringify(body) : undefined,
      });

      if (res.status === 401 && !refreshed) {
        refreshed = true;
        accessToken = null;
        await refresh();
        attempt--;
        continue;
      }

      const retryable =
        res.status === 429 ||
        (AMBIGUOUS_STATUSES.has(res.status) && IDEMPOTENT_METHODS.has(upper));
      if (retryable && attempt + 1 < MAX_ATTEMPTS) {
        await sleep(retryDelayMs(res.headers.get("retry-after"), attempt));
        continue;
      }

      if (!res.ok) throw new ClioApiError(upper, path, res.status);
      if (res.status === 204) return null;
      const text = await res.text();
      return text ? JSON.parse(text) : null;
    }
  }

  return { request };
}

module.exports = { createClioApi, ClioApiError, API_BASE };
