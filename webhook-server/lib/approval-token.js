"use strict";

// Approval links let Michael approve a consultation request from his
// new-lead email. The link carries only the SharePoint item ID and an expiry,
// signed with HMAC-SHA256, so it can't be guessed or edited and holds no
// client details.

const crypto = require("crypto");

const THIRTY_DAYS = 30 * 24 * 3600;
const HEX = /^[0-9a-f]+$/;

function createApprovalTokens({
  secret,
  ttlSeconds = THIRTY_DAYS,
  now = () => Date.now(),
  action = "approve",
}) {
  // Legacy "approve" tokens sign `${itemId}.${exp}` directly so links already
  // sent in Michael's inbox stay valid. Other actions domain-separate the
  // payload so tokens can never be replayed across routes.
  const prefix = action === "approve" ? "" : `${action}:`;

  function mac(itemId, exp) {
    return crypto
      .createHmac("sha256", secret)
      .update(`${prefix}${itemId}.${exp}`)
      .digest("hex");
  }

  function sign(itemId) {
    const exp = Math.floor(now() / 1000) + ttlSeconds;
    return { exp, sig: mac(itemId, exp) };
  }

  // The signature is checked before the expiry, so an edited exp reads as
  // "invalid" rather than "expired".
  function verify(itemId, exp, sig) {
    if (!/^\d+$/.test(String(exp))) return "invalid";
    if (typeof sig !== "string" || !HEX.test(sig)) return "invalid";
    const expected = mac(itemId, String(exp));
    if (sig.length !== expected.length) return "invalid";
    if (
      !crypto.timingSafeEqual(
        Buffer.from(sig, "hex"),
        Buffer.from(expected, "hex"),
      )
    ) {
      return "invalid";
    }
    return Number(exp) * 1000 < now() ? "expired" : "ok";
  }

  return { sign, verify };
}

function buildActionUrl(baseUrl, route, itemId, { exp, sig }) {
  const base = String(baseUrl).replace(/\/+$/, "");
  return `${base}/${route}/${encodeURIComponent(itemId)}?exp=${exp}&sig=${sig}`;
}

function buildApprovalUrl(baseUrl, itemId, token) {
  return buildActionUrl(baseUrl, "approve", itemId, token);
}

function buildDeclineUrl(baseUrl, itemId, token) {
  return buildActionUrl(baseUrl, "decline", itemId, token);
}

module.exports = { createApprovalTokens, buildApprovalUrl, buildDeclineUrl };
