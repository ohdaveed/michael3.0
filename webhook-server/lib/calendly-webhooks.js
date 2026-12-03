"use strict";

// Calendly webhook subscription management (API v2). Calendly has no UI for
// webhooks: subscriptions are created, listed and deleted through the API
// with a personal access token that carries the webhooks:read and
// webhooks:write scopes. Used by scripts/calendly-webhook.js; the server
// itself never calls this module.
//
// Reference: https://developer.calendly.com/api-docs (Webhooks section).

const API_BASE = "https://api.calendly.com";

// The two events the /webhooks/calendly handler understands.
const EVENTS = ["invitee.created", "invitee.canceled"];

class CalendlyApiError extends Error {
  constructor(status, body) {
    const detail = body && (body.message || body.title);
    super(`Calendly API ${status}${detail ? `: ${detail}` : ""}`);
    this.status = status;
    this.body = body;
  }
}

function createCalendlyWebhooksClient({ token, fetchImpl = fetch } = {}) {
  if (!token) throw new Error("A Calendly personal access token is required");

  async function api(path, { method = "GET", body } = {}) {
    const res = await fetchImpl(`${API_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 204) return null;
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new CalendlyApiError(res.status, data);
    return data;
  }

  // The token owner and their organization; subscriptions hang off these.
  async function whoAmI() {
    const { resource } = await api("/users/me");
    return { user: resource.uri, organization: resource.current_organization };
  }

  async function list({ organization, user, scope = "organization" }) {
    const params = new URLSearchParams({ organization, scope, count: "100" });
    if (scope === "user") params.set("user", user);
    const { collection } = await api(`/webhook_subscriptions?${params}`);
    return collection;
  }

  async function create({
    url,
    signingKey,
    organization,
    user,
    scope = "organization",
  }) {
    if (!/^https:\/\//.test(url)) {
      throw new Error("The callback URL must be a public https:// URL");
    }
    if (!signingKey) throw new Error("A signing key is required");
    const body = {
      url,
      events: EVENTS,
      organization,
      scope,
      signing_key: signingKey,
    };
    if (scope === "user") body.user = user;
    const { resource } = await api("/webhook_subscriptions", {
      method: "POST",
      body,
    });
    return resource;
  }

  // Accepts either the bare UUID or the full subscription URI from `list`.
  async function remove(uuidOrUri) {
    const uuid = String(uuidOrUri).split("/").pop();
    if (!uuid) throw new Error("A subscription UUID or URI is required");
    await api(`/webhook_subscriptions/${encodeURIComponent(uuid)}`, {
      method: "DELETE",
    });
  }

  return { whoAmI, list, create, remove };
}

module.exports = { createCalendlyWebhooksClient, CalendlyApiError, EVENTS };
