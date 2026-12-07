"use strict";

// The questionnaire invite carries a correlation value in its hidden `lead_id`
// field so a submission can be matched back to its Client Pipeline row. That
// value is in the client's hands, and SharePoint item IDs are small sequential
// integers, so a bare ID could be edited to mark somebody else's row as having
// received intake: Flow G would stop nudging that person and Michael would see
// a false "intake done". The value is therefore signed, and the format is
// `<itemId>.<exp>.<sig>` so one hidden field carries all three.
//
// The signing key is DERIVED from the webhook secret rather than shared with
// APPROVAL_SIGNING_SECRET. approval-token.js signs the same `itemId.exp`
// message, so a shared key would make an intake token a valid /approve
// signature, and that route emails the client a booking link.

const crypto = require("crypto");
const { createApprovalTokens } = require("./approval-token");

// Clients take their time over a 14-page questionnaire, and an expired token
// degrades to the email fallback rather than failing, so this is generous.
const NINETY_DAYS = 90 * 24 * 3600;

const TOKEN = /^(\d+)\.(\d+)\.([0-9a-f]+)$/;

function deriveKey(secret) {
  return crypto
    .createHmac("sha256", String(secret))
    .update("intake-lead-id.v1")
    .digest("hex");
}

function createIntakeTokens({ secret, ttlSeconds = NINETY_DAYS, now }) {
  if (!secret) throw new Error("createIntakeTokens requires a secret");
  const tokens = createApprovalTokens({
    secret: deriveKey(secret),
    ttlSeconds,
    ...(now ? { now } : {}),
  });

  function format(itemId) {
    const id = String(itemId);
    const { exp, sig } = tokens.sign(id);
    return `${id}.${exp}.${sig}`;
  }

  // Returns the item ID only when the signature checks out. "invalid" and
  // "expired" both leave itemId null, so a caller cannot use one by accident.
  function parse(value) {
    const match = TOKEN.exec(String(value == null ? "" : value).trim());
    if (!match) return { itemId: null, status: "invalid" };
    const [, itemId, exp, sig] = match;
    const status = tokens.verify(itemId, exp, sig);
    return { itemId: status === "ok" ? itemId : null, status };
  }

  return { format, parse };
}

module.exports = { createIntakeTokens };
