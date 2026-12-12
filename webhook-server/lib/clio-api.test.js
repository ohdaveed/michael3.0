"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createClioApi } = require("./clio-api");

function response(status, body, headers = {}) {
  const text = body === undefined ? "" : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k) => headers[k.toLowerCase()] ?? null },
    json: async () => body,
    text: async () => text,
  };
}

// Routes token requests and API requests to separate queues.
function fakeFetch({ tokens = [], api = [] }) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    const queue = url.endsWith("/oauth/token") ? tokens : api;
    const next = queue.shift();
    if (!next) throw new Error(`unexpected request to ${url}`);
    return next;
  };
  fn.calls = calls;
  return fn;
}

function client(fetchImpl, sleeps = []) {
  return createClioApi({
    clientId: "cid",
    clientSecret: "cs",
    refreshToken: "rt",
    fetchImpl,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
  });
}

test("mints an access token on first use and sends it as a bearer token", async () => {
  const f = fakeFetch({
    tokens: [response(200, { access_token: "at1" })],
    api: [response(200, { data: { id: 1 } })],
  });
  const res = await client(f).request("GET", "/matters/1.json", {
    query: { fields: "id,client{id}" },
  });
  assert.deepEqual(res, { data: { id: 1 } });
  const apiCall = f.calls[1];
  assert.equal(
    apiCall.url,
    "https://app.clio.com/api/v4/matters/1.json?fields=id%2Cclient%7Bid%7D",
  );
  assert.equal(apiCall.init.headers.Authorization, "Bearer at1");
});

test("reuses the access token across requests", async () => {
  const f = fakeFetch({
    tokens: [response(200, { access_token: "at1" })],
    api: [response(200, { data: 1 }), response(200, { data: 2 })],
  });
  const api = client(f);
  await api.request("GET", "/a.json");
  await api.request("GET", "/b.json");
  assert.equal(f.calls.filter((c) => c.url.endsWith("/oauth/token")).length, 1);
});

test("refreshes once on a 401 and retries the request", async () => {
  const f = fakeFetch({
    tokens: [
      response(200, { access_token: "old" }),
      response(200, { access_token: "new" }),
    ],
    api: [response(401, {}), response(200, { data: "ok" })],
  });
  const res = await client(f).request("GET", "/x.json");
  assert.deepEqual(res, { data: "ok" });
  assert.equal(f.calls[3].init.headers.Authorization, "Bearer new");
});

test("a second 401 after refreshing is thrown", async () => {
  const f = fakeFetch({
    tokens: [
      response(200, { access_token: "a" }),
      response(200, { access_token: "b" }),
    ],
    api: [response(401, {}), response(401, {})],
  });
  await assert.rejects(client(f).request("GET", "/x.json"), (err) => {
    assert.equal(err.status, 401);
    return true;
  });
});

test("retries a 429 honouring Retry-After", async () => {
  const sleeps = [];
  const f = fakeFetch({
    tokens: [response(200, { access_token: "a" })],
    api: [
      response(429, {}, { "retry-after": "3" }),
      response(200, { data: 1 }),
    ],
  });
  await client(f, sleeps).request("POST", "/webhooks.json", {
    body: { data: {} },
  });
  assert.deepEqual(sleeps, [3000]);
});

test("retries a 503 on GET but not on POST", async () => {
  const getFetch = fakeFetch({
    tokens: [response(200, { access_token: "a" })],
    api: [response(503, {}), response(200, { data: 1 })],
  });
  await client(getFetch).request("GET", "/x.json");

  const postFetch = fakeFetch({
    tokens: [response(200, { access_token: "a" })],
    api: [response(503, {})],
  });
  await assert.rejects(
    client(postFetch).request("POST", "/x.json", { body: {} }),
    (err) => {
      assert.equal(err.status, 503);
      return true;
    },
  );
});

test("an error names the method, path and status but not the body", async () => {
  const f = fakeFetch({
    tokens: [response(200, { access_token: "a" })],
    api: [response(404, { error: { message: "Jane Doe not found" } })],
  });
  await assert.rejects(client(f).request("GET", "/contacts/9.json"), (err) => {
    assert.equal(err.message, "Clio API GET /contacts/9.json failed (404)");
    return true;
  });
});

test("a 204 returns null and a JSON body is sent with its content type", async () => {
  const f = fakeFetch({
    tokens: [response(200, { access_token: "a" })],
    api: [response(204)],
  });
  const res = await client(f).request("PATCH", "/webhooks/1.json", {
    body: { data: { expires_at: "x" } },
  });
  assert.equal(res, null);
  assert.equal(f.calls[1].init.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(f.calls[1].init.body), {
    data: { expires_at: "x" },
  });
});
