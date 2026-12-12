"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Writable } = require("node:stream");
const { createClioGrowClient } = require("./clio-grow");
const { createLogger } = require("./logger");

test("submitLead returns skipped:true without calling fetch when inboxToken is blank", async () => {
  let called = false;
  const client = createClioGrowClient({
    inboxToken: "",
    fetchImpl: async () => {
      called = true;
      return { ok: true, status: 201 };
    },
  });
  const res = await client.submitLead({
    firstName: "Jane",
    lastName: "Doe",
    email: "jane@example.com",
    phone: "",
    message: "Trust question",
    referringUrl: "https://www.lehr-law.com/services.html",
    source: "Website Assistant",
  });
  assert.deepEqual(res, { ok: true, skipped: true });
  assert.equal(called, false);
});

test("submitLead POSTs Clio Grow inbox_leads payload with required headers", async () => {
  const requests = [];
  const client = createClioGrowClient({
    inboxToken: "secret-clio-token",
    fetchImpl: async (url, init) => {
      requests.push({ url, init });
      return { ok: true, status: 201, text: async () => "" };
    },
  });

  const res = await client.submitLead({
    firstName: "Jane",
    lastName: "Doe",
    email: "jane@example.com",
    phone: "415-555-0100",
    message: "Service: Complete Living Trust Package\nNeed a trust.",
    referringUrl: "https://www.lehr-law.com/living-trusts.html",
    source: "Website Assistant",
  });

  assert.deepEqual(res, { ok: true, status: 201 });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "https://grow.clio.com/inbox_leads");
  assert.equal(requests[0].init.method, "POST");
  assert.deepEqual(requests[0].init.headers, {
    "Content-Type": "application/json",
    Accept: "application/json",
  });
  assert.deepEqual(JSON.parse(requests[0].init.body), {
    inbox_lead_token: "secret-clio-token",
    inbox_lead: {
      from_first: "Jane",
      from_last: "Doe",
      from_email: "jane@example.com",
      from_phone: "415-555-0100",
      from_message: "Service: Complete Living Trust Package\nNeed a trust.",
      referring_url: "https://www.lehr-law.com/living-trusts.html",
      from_source: "Website Assistant",
    },
  });
});

test("submitLead retries transient 503 responses up to 2 times and succeeds", async () => {
  let attempts = 0;
  const client = createClioGrowClient({
    inboxToken: "tok",
    retryDelayMs: 0,
    fetchImpl: async () => {
      attempts += 1;
      if (attempts < 3) {
        return { ok: false, status: 503, text: async () => "unavailable" };
      }
      return { ok: true, status: 201, text: async () => "" };
    },
  });

  const res = await client.submitLead({
    firstName: "Jane",
    lastName: "Doe",
    email: "",
    phone: "415-555-0100",
    message: "Callback request",
    referringUrl: "https://www.lehr-law.com/",
    source: "Website Assistant",
  });
  assert.equal(attempts, 3);
  assert.deepEqual(res, { ok: true, status: 201 });
});

test("submitLead does not retry 400 and never leaks inboxToken in thrown error", async () => {
  let attempts = 0;
  const client = createClioGrowClient({
    inboxToken: "super-secret-token-xyz",
    retryDelayMs: 0,
    fetchImpl: async () => {
      attempts += 1;
      return {
        ok: false,
        status: 400,
        text: async () => "invalid inbox_lead_token super-secret-token-xyz",
      };
    },
  });

  await assert.rejects(
    () =>
      client.submitLead({
        firstName: "Jane",
        lastName: "Doe",
        email: "jane@example.com",
        phone: "",
        message: "Test",
        referringUrl: "https://www.lehr-law.com/",
        source: "Website Assistant",
      }),
    (err) => {
      assert.equal(err.status, 400);
      assert.equal(err.message.includes("super-secret-token-xyz"), false);
      return true;
    },
  );
  assert.equal(attempts, 1);
});

test("submitLead attaches AbortSignal timeout to each fetch call", async () => {
  let capturedSignal = null;
  const client = createClioGrowClient({
    inboxToken: "tok",
    timeoutMs: 2500,
    fetchImpl: async (_url, init) => {
      capturedSignal = init.signal;
      return { ok: true, status: 201, text: async () => "" };
    },
  });

  await client.submitLead({
    firstName: "Jane",
    lastName: "Doe",
    email: "jane@example.com",
    phone: "",
    message: "Test",
    referringUrl: "https://www.lehr-law.com/",
    source: "Website Assistant",
  });

  assert.ok(capturedSignal instanceof AbortSignal);
  assert.equal(capturedSignal.aborted, false);
});

test("submitLead retries 429, 502, and 504 responses up to 2 times", async () => {
  for (const status of [429, 502, 504]) {
    let attempts = 0;
    const client = createClioGrowClient({
      inboxToken: "tok",
      retryDelayMs: 0,
      fetchImpl: async () => {
        attempts += 1;
        if (attempts < 3) {
          return { ok: false, status, text: async () => "retryable" };
        }
        return { ok: true, status: 201, text: async () => "" };
      },
    });

    const res = await client.submitLead({
      firstName: "Jane",
      lastName: "Doe",
      email: "jane@example.com",
      phone: "",
      message: "Test",
      referringUrl: "https://www.lehr-law.com/",
      source: "Website Assistant",
    });
    assert.equal(attempts, 3);
    assert.deepEqual(res, { ok: true, status: 201 });
  }
});

test("submitLead throws with err.status after exhausting retries on 503", async () => {
  let attempts = 0;
  const client = createClioGrowClient({
    inboxToken: "tok-503",
    retryDelayMs: 0,
    fetchImpl: async () => {
      attempts += 1;
      return { ok: false, status: 503, text: async () => "down for tok-503" };
    },
  });

  await assert.rejects(
    () =>
      client.submitLead({
        firstName: "Jane",
        lastName: "Doe",
        email: "jane@example.com",
        phone: "",
        message: "Test",
        referringUrl: "https://www.lehr-law.com/",
        source: "Website Assistant",
      }),
    (err) => {
      assert.equal(err.status, 503);
      assert.equal(err.message.includes("tok-503"), false);
      return true;
    },
  );
  assert.equal(attempts, 3);
});

test("submitLead does not retry 401, 403, 404, or 422 responses", async () => {
  for (const status of [401, 403, 404, 422]) {
    let attempts = 0;
    const client = createClioGrowClient({
      inboxToken: "tok",
      retryDelayMs: 0,
      fetchImpl: async () => {
        attempts += 1;
        return { ok: false, status, text: async () => "client error" };
      },
    });

    await assert.rejects(
      () =>
        client.submitLead({
          firstName: "Jane",
          lastName: "Doe",
          email: "jane@example.com",
          phone: "",
          message: "Test",
          referringUrl: "https://www.lehr-law.com/",
          source: "Website Assistant",
        }),
      (err) => err.status === status,
    );
    assert.equal(attempts, 1);
  }
});

test("submitLead retries network errors and throws with err.status and scrubbed token when persistent", async () => {
  let attempts = 0;
  const client = createClioGrowClient({
    inboxToken: "net-secret-token",
    retryDelayMs: 0,
    fetchImpl: async () => {
      attempts += 1;
      throw new Error("socket hang up for net-secret-token");
    },
  });

  await assert.rejects(
    () =>
      client.submitLead({
        firstName: "Jane",
        lastName: "Doe",
        email: "jane@example.com",
        phone: "",
        message: "Test",
        referringUrl: "https://www.lehr-law.com/",
        source: "Website Assistant",
      }),
    (err) => {
      assert.equal(typeof err.status, "number");
      assert.equal(err.status, 502);
      assert.equal(err.message.includes("net-secret-token"), false);
      return true;
    },
  );
  assert.equal(attempts, 3);
});

test("submitLead attaches 504 status on timeout/abort errors after retries", async () => {
  let attempts = 0;
  const client = createClioGrowClient({
    inboxToken: "tok",
    retryDelayMs: 0,
    fetchImpl: async () => {
      attempts += 1;
      const err = new Error("The operation was aborted due to timeout");
      err.name = "TimeoutError";
      throw err;
    },
  });

  await assert.rejects(
    () =>
      client.submitLead({
        firstName: "Jane",
        lastName: "Doe",
        email: "jane@example.com",
        phone: "",
        message: "Test",
        referringUrl: "https://www.lehr-law.com/",
        source: "Website Assistant",
      }),
    (err) => err.status === 504,
  );
  assert.equal(attempts, 3);
});

test("submitLead logs only safe metadata and never emits echoed PII from HTTP 422", async () => {
  const rawLogs = [];
  const stream = new Writable({
    write(chunk, _enc, cb) {
      rawLogs.push(chunk.toString());
      cb();
    },
  });

  const client = createClioGrowClient({
    inboxToken: "secret-422-token",
    retryDelayMs: 0,
    logger: createLogger(stream),
    fetchImpl: async () => ({
      ok: false,
      status: 422,
      text: async () =>
        '{"error":"invalid from_email jane@example.com and from_phone 415-555-0100 for secret-422-token"}',
    }),
  });

  await assert.rejects(
    () =>
      client.submitLead({
        firstName: "Jane",
        lastName: "Doe",
        email: "jane@example.com",
        phone: "415-555-0100",
        message: "Trust question",
        referringUrl: "https://www.lehr-law.com/",
        source: "Website Assistant",
      }),
    (err) => err.status === 422,
  );

  assert.equal(rawLogs.length, 1);
  const parsed = JSON.parse(rawLogs[0]);
  assert.equal(parsed.scope, "clio-grow");
  assert.equal(parsed.status, 422);
  assert.equal(parsed.attempts, 1);
  assert.equal(parsed.errorType, "http");
  assert.equal(typeof parsed.durationMs, "number");
  assert.equal(parsed.err, undefined);
  assert.equal(rawLogs[0].includes("jane@example.com"), false);
  assert.equal(rawLogs[0].includes("415-555-0100"), false);
  assert.equal(rawLogs[0].includes("secret-422-token"), false);
});
