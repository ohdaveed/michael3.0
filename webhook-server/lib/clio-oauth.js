"use strict";

// OAuth 2.0 authorization-code flow for the Clio Manage API.
//
// Reference: https://docs.developers.clio.com/api-docs/clio-manage/authorization/
// - Authorize: GET https://app.clio.com/oauth/authorize
// - Token:     POST https://app.clio.com/oauth/token (form-encoded)
// - Access tokens last 30 days (expires_in 2592000). Manage refresh tokens do
//   not expire and are not rotated on use, so one refresh token stored as a
//   Railway variable is enough; the service never needs to write it back.
//
// Only the US region is supported (app.clio.com), which matches the Clio Grow
// inbox the service already posts to. EU/CA/AU accounts live on their own
// hosts and would need CLIO_HOST support added here.

const crypto = require("crypto");

const CLIO_HOST = "https://app.clio.com";
const STATE_TTL_MS = 15 * 60 * 1000;

class ClioAuthError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// The `state` parameter is signed rather than stored, so the callback still
// verifies after a Railway restart between the two halves of the flow.
// Keyed with the client secret: only this service can mint a valid one.
function signState(clientSecret, now = Date.now()) {
  const exp = String(now + STATE_TTL_MS);
  const nonce = crypto.randomBytes(12).toString("hex");
  const sig = crypto
    .createHmac("sha256", clientSecret)
    .update(`clio-oauth.${exp}.${nonce}`)
    .digest("hex");
  return `${exp}.${nonce}.${sig}`;
}

function verifyState(clientSecret, state, now = Date.now()) {
  const parts = String(state || "").split(".");
  if (parts.length !== 3) return false;
  const [exp, nonce, sig] = parts;
  const expMs = Number(exp);
  if (!Number.isFinite(expMs) || expMs < now) return false;
  const expected = crypto
    .createHmac("sha256", clientSecret)
    .update(`clio-oauth.${exp}.${nonce}`)
    .digest();
  const received = Buffer.from(sig, "hex");
  if (received.length !== expected.length) return false;
  return crypto.timingSafeEqual(received, expected);
}

function buildAuthorizeUrl({ clientId, redirectUri, state }) {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
    // Send a declined grant back to us rather than to a Clio error page, so
    // the callback can say what happened.
    redirect_on_decline: "true",
  });
  return `${CLIO_HOST}/oauth/authorize?${params}`;
}

async function postToken(form, fetchImpl) {
  const res = await fetchImpl(`${CLIO_HOST}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form).toString(),
  });
  // The body is left out of the error: a token endpoint can echo the grant.
  if (!res.ok) {
    throw new ClioAuthError(
      `Clio token request failed (${res.status})`,
      res.status,
    );
  }
  const body = await res.json();
  if (!body || !body.access_token) {
    throw new ClioAuthError(
      "Clio token response had no access_token",
      res.status,
    );
  }
  return body;
}

function exchangeCode({
  clientId,
  clientSecret,
  code,
  redirectUri,
  fetchImpl = fetch,
}) {
  return postToken(
    {
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
    },
    fetchImpl,
  );
}

function refreshAccessToken({
  clientId,
  clientSecret,
  refreshToken,
  fetchImpl = fetch,
}) {
  return postToken(
    {
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    },
    fetchImpl,
  );
}

module.exports = {
  CLIO_HOST,
  ClioAuthError,
  signState,
  verifyState,
  buildAuthorizeUrl,
  exchangeCode,
  refreshAccessToken,
};
