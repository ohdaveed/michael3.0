"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createCalendlyClient } = require("./calendly-api");

const ET = "https://api.calendly.com/event_types/ET1";
const URL_OK = "https://calendly.com/d/abc-123";

function response(status, body, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k) => headers[k.toLowerCase()] ?? null },
    json: async () => body,
  };
}

function fakeFetch(responses) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  fn.calls = calls;
  return fn;
}

function client(fetchImpl, sleeps = []) {
  return createCalendlyClient({
    token: "tok",
    eventTypeUri: ET,
    fetchImpl,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
  });
}

test("createSingleUseLink posts the single-use body", async () => {
  const f = fakeFetch([response(201, { resource: { booking_url: URL_OK } })]);
  await client(f).createSingleUseLink();
  const { url, init } = f.calls[0];
  assert.equal(url, "https://api.calendly.com/scheduling_links");
  assert.equal(init.method, "POST");
  assert.equal(init.headers.Authorization, "Bearer tok");
  assert.equal(init.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(init.body), {
    max_event_count: 1,
    owner: ET,
    owner_type: "EventType",
  });
});

test("returns resource.booking_url", async () => {
  const f = fakeFetch([response(201, { resource: { booking_url: URL_OK } })]);
  assert.equal(await client(f).createSingleUseLink(), URL_OK);
});

test("retries a 429 honouring Retry-After then succeeds", async () => {
  const sleeps = [];
  const f = fakeFetch([
    response(429, {}, { "retry-after": "2" }),
    response(201, { resource: { booking_url: URL_OK } }),
  ]);
  assert.equal(await client(f, sleeps).createSingleUseLink(), URL_OK);
  assert.deepEqual(sleeps, [2000]);
  assert.equal(f.calls.length, 2);
});

test("does not retry a 500", async () => {
  const f = fakeFetch([response(500, {})]);
  await assert.rejects(client(f).createSingleUseLink(), (err) => {
    assert.equal(err.status, 500);
    return true;
  });
  assert.equal(f.calls.length, 1);
});

test("rejects when booking_url is missing", async () => {
  const f = fakeFetch([response(201, { resource: {} })]);
  await assert.rejects(client(f).createSingleUseLink(), /booking_url/);
});

test("gives up after maxAttempts 429s", async () => {
  const f = fakeFetch([
    response(429, {}),
    response(429, {}),
    response(429, {}),
  ]);
  await assert.rejects(client(f).createSingleUseLink(), (err) => {
    assert.equal(err.status, 429);
    return true;
  });
  assert.equal(f.calls.length, 3);
});

test("error messages never include the token", async () => {
  const f = fakeFetch([response(401, { message: "Bearer tok is bad" })]);
  await assert.rejects(client(f).createSingleUseLink(), (err) => {
    assert.ok(!err.message.includes("tok"));
    return true;
  });
});
