"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  createCalendlyWebhooksClient,
  CalendlyApiError,
  EVENTS,
} = require("./calendly-webhooks");

const ORG = "https://api.calendly.com/organizations/ORG1";
const USER = "https://api.calendly.com/users/USER1";

function fakeFetch(responder) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    const { status = 200, body = null } = responder(url, options) || {};
    return {
      status,
      ok: status >= 200 && status < 300,
      json: async () => body,
    };
  };
  return { calls, fetchImpl };
}

test("requires a token", () => {
  assert.throws(() => createCalendlyWebhooksClient({}), /access token/);
});

test("whoAmI returns the token owner's user and organization URIs", async () => {
  const { calls, fetchImpl } = fakeFetch(() => ({
    body: { resource: { uri: USER, current_organization: ORG } },
  }));
  const client = createCalendlyWebhooksClient({ token: "t", fetchImpl });

  assert.deepEqual(await client.whoAmI(), { user: USER, organization: ORG });
  assert.equal(calls[0].url, "https://api.calendly.com/users/me");
  assert.equal(calls[0].options.headers.Authorization, "Bearer t");
});

test("list queries organization scope by default", async () => {
  const { calls, fetchImpl } = fakeFetch(() => ({
    body: { collection: [{ uri: "x" }] },
  }));
  const client = createCalendlyWebhooksClient({ token: "t", fetchImpl });

  const subs = await client.list({ organization: ORG });

  assert.deepEqual(subs, [{ uri: "x" }]);
  const url = new URL(calls[0].url);
  assert.equal(url.pathname, "/webhook_subscriptions");
  assert.equal(url.searchParams.get("organization"), ORG);
  assert.equal(url.searchParams.get("scope"), "organization");
  assert.equal(url.searchParams.has("user"), false);
});

test("list with user scope also sends the user", async () => {
  const { calls, fetchImpl } = fakeFetch(() => ({ body: { collection: [] } }));
  const client = createCalendlyWebhooksClient({ token: "t", fetchImpl });

  await client.list({ organization: ORG, user: USER, scope: "user" });

  const url = new URL(calls[0].url);
  assert.equal(url.searchParams.get("scope"), "user");
  assert.equal(url.searchParams.get("user"), USER);
});

test("create POSTs both handled events with the signing key", async () => {
  const { calls, fetchImpl } = fakeFetch(() => ({
    status: 201,
    body: { resource: { uri: "sub-uri", state: "active" } },
  }));
  const client = createCalendlyWebhooksClient({ token: "t", fetchImpl });

  const created = await client.create({
    url: "https://hooks.example.com/webhooks/calendly",
    signingKey: "secret",
    organization: ORG,
  });

  assert.equal(created.uri, "sub-uri");
  assert.equal(calls[0].options.method, "POST");
  const body = JSON.parse(calls[0].options.body);
  assert.deepEqual(body, {
    url: "https://hooks.example.com/webhooks/calendly",
    events: EVENTS,
    organization: ORG,
    scope: "organization",
    signing_key: "secret",
  });
  assert.deepEqual(EVENTS, ["invitee.created", "invitee.canceled"]);
});

test("create with user scope includes the user", async () => {
  const { calls, fetchImpl } = fakeFetch(() => ({
    status: 201,
    body: { resource: {} },
  }));
  const client = createCalendlyWebhooksClient({ token: "t", fetchImpl });

  await client.create({
    url: "https://hooks.example.com/webhooks/calendly",
    signingKey: "secret",
    organization: ORG,
    user: USER,
    scope: "user",
  });

  assert.equal(JSON.parse(calls[0].options.body).user, USER);
});

test("create rejects a non-https URL and a missing signing key before calling the API", async () => {
  const { calls, fetchImpl } = fakeFetch(() => ({}));
  const client = createCalendlyWebhooksClient({ token: "t", fetchImpl });

  await assert.rejects(
    client.create({
      url: "http://localhost:3000/webhooks/calendly",
      signingKey: "s",
      organization: ORG,
    }),
    /https/,
  );
  await assert.rejects(
    client.create({
      url: "https://hooks.example.com/webhooks/calendly",
      organization: ORG,
    }),
    /signing key/,
  );
  assert.equal(calls.length, 0);
});

test("API errors carry the status and Calendly's message", async () => {
  const { fetchImpl } = fakeFetch(() => ({
    status: 409,
    body: {
      title: "Already Exists",
      message: "Hook with this url already exists",
    },
  }));
  const client = createCalendlyWebhooksClient({ token: "t", fetchImpl });

  await assert.rejects(
    client.create({
      url: "https://hooks.example.com/webhooks/calendly",
      signingKey: "s",
      organization: ORG,
    }),
    (err) =>
      err instanceof CalendlyApiError &&
      err.status === 409 &&
      /already exists/.test(err.message),
  );
});

test("remove accepts a full subscription URI and DELETEs by UUID", async () => {
  const { calls, fetchImpl } = fakeFetch(() => ({ status: 204 }));
  const client = createCalendlyWebhooksClient({ token: "t", fetchImpl });

  await client.remove("https://api.calendly.com/webhook_subscriptions/ABC-123");

  assert.equal(
    calls[0].url,
    "https://api.calendly.com/webhook_subscriptions/ABC-123",
  );
  assert.equal(calls[0].options.method, "DELETE");
});
