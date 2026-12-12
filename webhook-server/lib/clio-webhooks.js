"use strict";

// Lifecycle of the two Clio Manage webhooks this service listens to, and the
// signature check on their deliveries.
//
// Reference: https://docs.developers.clio.com/guides/clio-manage/webhooks/
// - A new webhook is `pending` until a handshake: Clio POSTs to the URL with
//   the secret in `X-Hook-Secret` (and the webhook id as data.webhook_id).
//   It is confirmed either by echoing that header in a 200, or later with
//   PUT /webhooks/{id}/activate carrying the same header.
// - Every delivery is signed: `X-Hook-Signature` is the hex HMAC-SHA256 of
//   the raw body, keyed with that secret.
// - Webhooks expire (3 days by default, 31 at most) and are extended with a
//   PATCH of `expires_at`.
//
// Anyone can POST an `X-Hook-Secret` header at a public URL, and a secret we
// accepted from an impostor would let them sign fake "bill paid" events. So
// a handshake is never taken on trust. Its secret becomes a candidate, and
// is used only once Clio itself accepts it through the authenticated
// activate call (or matches the `shared_secret` the API returned for a
// webhook we just created). The secrets live in memory; after a restart the
// webhook list from the API supplies them again, and a webhook whose secret
// cannot be recovered is replaced.

const crypto = require("crypto");

// What each webhook carries. On `updated` events Clio filters by the fields
// selected: a bill webhook with `state` selected fires when the state
// changes, which is what "paid" is.
const MODELS = {
  matter: { events: ["created"], fields: "id" },
  bill: { events: ["updated"], fields: "id,state" },
};

const DAY_MS = 24 * 60 * 60 * 1000;
const LIFETIME_MS = 30 * DAY_MS; // inside Clio's 31-day maximum
const RENEW_WITHIN_MS = 2 * DAY_MS;
const MAX_PENDING_IDS = 10;
const MAX_CANDIDATES_PER_ID = 5;
const MAX_SECRET_LENGTH = 512;
const LIST_FIELDS = "id,url,model,status,expires_at,shared_secret";

function createClioWebhooks({
  api,
  url,
  now = () => Date.now(),
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  handshakeWaitMs = 15_000,
  pollMs = 500,
  log = { info() {}, warn() {}, error() {} },
}) {
  if (!/^https:\/\//.test(String(url || ""))) {
    throw new Error("The Clio webhook URL must be https://");
  }

  const secrets = new Map(); // webhookId -> { secret, model }
  const candidates = new Map(); // webhookId -> Set of handshake secrets
  const expected = new Map(); // webhookId -> shared_secret from the create call
  const echoed = new Set(); // webhookIds confirmed by echoing the handshake
  let awaiting = 0; // webhook creations waiting for their handshake
  let running = null;

  function expiresAt() {
    return new Date(now() + LIFETIME_MS).toISOString();
  }

  // Returns true when the handshake can be confirmed on the spot by echoing
  // the header, which is only when the secret matches what the API already
  // told us for a webhook we created. Otherwise the secret waits as a
  // candidate for the activate call.
  function recordHandshake(webhookId, secret) {
    const id = Number(webhookId);
    const value = String(secret || "");
    if (!Number.isSafeInteger(id) || id <= 0) return false;
    if (!value || value.length > MAX_SECRET_LENGTH) return false;

    // Handshakes only arrive right after this service creates a webhook, so
    // outside that window there is nothing to record. This also stops
    // strangers filling the candidate table ahead of a real handshake.
    if (awaiting === 0) return false;

    const want = expected.get(id);
    if (want && safeEqual(want, value)) {
      echoed.add(id);
      return true;
    }

    let set = candidates.get(id);
    if (!set) {
      if (candidates.size >= MAX_PENDING_IDS) return false;
      set = new Set();
      candidates.set(id, set);
    }
    if (set.size < MAX_CANDIDATES_PER_ID) set.add(value);
    return false;
  }

  // Returns { webhookId, model } for a correctly signed body, else null.
  function verify(rawBody, signatureHeader) {
    const received = Buffer.from(String(signatureHeader || ""), "hex");
    if (received.length !== 32) return null;
    for (const [webhookId, { secret, model }] of secrets) {
      const digest = crypto
        .createHmac("sha256", secret)
        .update(String(rawBody || ""))
        .digest();
      if (crypto.timingSafeEqual(digest, received)) {
        return { webhookId, model };
      }
    }
    return null;
  }

  async function listOurs() {
    const res = await api.request("GET", "/webhooks.json", {
      query: { fields: LIST_FIELDS, limit: "200" },
    });
    return ((res && res.data) || []).filter((h) => h.url === url);
  }

  async function remove(id) {
    await api.request("DELETE", `/webhooks/${encodeURIComponent(id)}.json`);
    secrets.delete(id);
  }

  async function activate(id, secret) {
    try {
      await api.request("PUT", `/webhooks/${encodeURIComponent(id)}/activate`, {
        headers: { "X-Hook-Secret": secret },
      });
      return true;
    } catch (err) {
      if (err.status >= 400 && err.status < 500) return false;
      throw err;
    }
  }

  // Waits for Clio's handshake to reach /webhooks/clio, then confirms the
  // webhook with whichever candidate Clio accepts.
  async function confirm(hook, model) {
    const id = hook.id;
    const known = hook.shared_secret || null;
    if (known) expected.set(id, known);
    try {
      const tried = new Set();
      const deadline = now() + handshakeWaitMs;
      for (;;) {
        if (echoed.has(id)) {
          secrets.set(id, { secret: known, model });
          return true;
        }
        const pending = [...(candidates.get(id) || [])].filter(
          (s) => !tried.has(s),
        );
        // A candidate equal to the API's own secret goes first.
        pending.sort((a, b) => (b === known) - (a === known));
        for (const secret of pending) {
          tried.add(secret);
          if (await activate(id, secret)) {
            secrets.set(id, { secret, model });
            return true;
          }
        }
        if (now() >= deadline) break;
        await sleep(pollMs);
      }

      // No handshake arrived, or none was accepted. If the API gave us the
      // secret, the webhook may already be enabled (an echoed handshake) or
      // may accept the secret directly.
      if (known) {
        const current = await api.request(
          "GET",
          `/webhooks/${encodeURIComponent(id)}.json`,
          { query: { fields: "id,status" } },
        );
        const status = current && current.data && current.data.status;
        if (status === "enabled" || (await activate(id, known))) {
          secrets.set(id, { secret: known, model });
          return true;
        }
      }
      return false;
    } finally {
      candidates.delete(id);
      expected.delete(id);
      echoed.delete(id);
    }
  }

  async function create(model) {
    const spec = MODELS[model];
    const res = await api.request("POST", "/webhooks.json", {
      query: { fields: "id,status,expires_at,shared_secret" },
      body: {
        data: {
          url,
          model,
          events: spec.events,
          fields: spec.fields,
          expires_at: expiresAt(),
        },
      },
    });
    return res.data;
  }

  async function ensureOnce() {
    const ours = await listOurs();
    const results = [];
    const keepIds = new Set();

    for (const model of Object.keys(MODELS)) {
      const mine = ours.filter((h) => h.model === model);
      const keep = mine.find(
        (h) =>
          h.status === "enabled" &&
          ((secrets.get(h.id) || {}).secret || h.shared_secret),
      );

      for (const h of mine) {
        if (h !== keep) {
          await remove(h.id);
          results.push({ model, action: "deleted", id: h.id });
        }
      }

      if (keep) {
        keepIds.add(keep.id);
        const secret =
          (secrets.get(keep.id) || {}).secret || keep.shared_secret;
        secrets.set(keep.id, { secret, model });
        const expiry = Date.parse(keep.expires_at || "");
        if (!Number.isFinite(expiry) || expiry - now() < RENEW_WITHIN_MS) {
          await api.request(
            "PATCH",
            `/webhooks/${encodeURIComponent(keep.id)}.json`,
            {
              body: { data: { expires_at: expiresAt() } },
            },
          );
          results.push({ model, action: "renewed", id: keep.id });
        } else {
          results.push({ model, action: "ok", id: keep.id });
        }
        continue;
      }

      let confirmed;
      let hook;
      awaiting++;
      try {
        hook = await create(model);
        confirmed = await confirm(hook, model);
      } finally {
        awaiting--;
        if (awaiting === 0) candidates.clear();
      }
      if (confirmed) {
        keepIds.add(hook.id);
        results.push({ model, action: "created", id: hook.id });
      } else {
        // Left for the next run to replace; it receives nothing while pending.
        log.error({ model, webhookId: hook.id }, "clio webhook not confirmed");
        results.push({ model, action: "unconfirmed", id: hook.id });
      }
    }

    for (const id of [...secrets.keys()]) {
      if (!keepIds.has(id)) secrets.delete(id);
    }
    return results;
  }

  // Idempotent and safe to call on a timer: overlapping calls share one run.
  function ensure() {
    if (!running) {
      running = ensureOnce().finally(() => {
        running = null;
      });
    }
    return running;
  }

  return {
    ensure,
    recordHandshake,
    verify,
    // For tests and the startup log only.
    activeCount: () => secrets.size,
  };
}

function safeEqual(a, b) {
  const x = crypto.createHash("sha256").update(String(a)).digest();
  const y = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

module.exports = { createClioWebhooks, MODELS, LIFETIME_MS, RENEW_WITHIN_MS };
