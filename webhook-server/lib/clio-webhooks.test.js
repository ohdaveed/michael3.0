"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const { createClioWebhooks, LIFETIME_MS } = require("./clio-webhooks");

const URL_OK = "https://hooks.example.com/webhooks/clio";
const NOW = Date.parse("2026-12-12T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

function sign(secret, body) {
  return crypto.createHmac("sha256", secret).update(body).digest("hex");
}

// A fake Clio API. `handler(method, path, opts)` returns the response body or
// throws an error with a status.
function fakeApi(handler) {
  const calls = [];
  return {
    calls,
    request: async (method, path, opts = {}) => {
      calls.push({ method, path, opts });
      return handler(method, path, opts);
    },
  };
}

function httpError(status) {
  const err = new Error(`status ${status}`);
  err.status = status;
  return err;
}

function hooks(api, extra = {}) {
  return createClioWebhooks({
    api,
    url: URL_OK,
    now: () => NOW,
    sleep: async () => {},
    handshakeWaitMs: 0,
    ...extra,
  });
}

function existing(overrides) {
  return {
    id: 1,
    url: URL_OK,
    model: "matter",
    status: "enabled",
    expires_at: new Date(NOW + 20 * DAY).toISOString(),
    shared_secret: "s-matter",
    ...overrides,
  };
}

test("refuses a non-https URL", () => {
  assert.throws(
    () => createClioWebhooks({ api: fakeApi(() => ({})), url: "http://x" }),
    /https/,
  );
});

test("keeps healthy webhooks and learns their secrets from the list", async () => {
  const api = fakeApi((method, path) => {
    if (method === "GET" && path === "/webhooks.json") {
      return {
        data: [
          existing({}),
          existing({ id: 2, model: "bill", shared_secret: "s-bill" }),
          existing({
            id: 3,
            url: "https://someone-else.example.com/hook",
            model: "bill",
          }),
        ],
      };
    }
    throw new Error(`unexpected ${method} ${path}`);
  });
  const h = hooks(api);
  const results = await h.ensure();
  assert.deepEqual(
    results.map((r) => [r.model, r.action, r.id]),
    [
      ["matter", "ok", 1],
      ["bill", "ok", 2],
    ],
  );
  const body = '{"data":{"id":5},"meta":{"event":"updated","webhook_id":2}}';
  assert.deepEqual(h.verify(body, sign("s-bill", body)), {
    webhookId: 2,
    model: "bill",
  });
  assert.deepEqual(h.verify(body, sign("s-matter", body)), {
    webhookId: 1,
    model: "matter",
  });
  assert.equal(h.verify(body, sign("wrong", body)), null);
  assert.equal(h.verify(body, "not-hex"), null);
  assert.equal(h.verify(body, ""), null);
});

test("renews a webhook expiring within two days", async () => {
  const api = fakeApi((method, path) => {
    if (method === "GET") {
      return {
        data: [
          existing({ expires_at: new Date(NOW + DAY).toISOString() }),
          existing({ id: 2, model: "bill" }),
        ],
      };
    }
    if (method === "PATCH") return null;
    throw new Error(`unexpected ${method} ${path}`);
  });
  const results = await hooks(api).ensure();
  assert.equal(results[0].action, "renewed");
  const patch = api.calls.find((c) => c.method === "PATCH");
  assert.equal(patch.path, "/webhooks/1.json");
  assert.equal(
    patch.opts.body.data.expires_at,
    new Date(NOW + LIFETIME_MS).toISOString(),
  );
  assert.ok(LIFETIME_MS <= 31 * DAY);
});

test("replaces a suspended webhook and confirms the new one through activate", async () => {
  let h;
  let created = 0;
  const api = fakeApi((method, path, opts) => {
    if (method === "GET" && path === "/webhooks.json") {
      return {
        data: [
          existing({ status: "suspended" }),
          existing({ id: 2, model: "bill" }),
        ],
      };
    }
    if (method === "DELETE") return null;
    if (method === "POST" && path === "/webhooks.json") {
      created++;
      // Clio's handshake reaches the route: one impostor, then the real one.
      h.recordHandshake(10, "forged");
      h.recordHandshake(10, "real-secret");
      return { data: { id: 10, status: "pending" } };
    }
    if (method === "PUT" && path === "/webhooks/10/activate") {
      if (opts.headers["X-Hook-Secret"] === "real-secret") return null;
      throw httpError(422);
    }
    throw new Error(`unexpected ${method} ${path}`);
  });
  h = hooks(api);
  const results = await h.ensure();

  assert.equal(created, 1);
  assert.deepEqual(
    results.map((r) => [r.model, r.action, r.id]),
    [
      ["matter", "deleted", 1],
      ["matter", "created", 10],
      ["bill", "ok", 2],
    ],
  );
  const post = api.calls.find((c) => c.method === "POST");
  assert.deepEqual(post.opts.body.data.events, ["created"]);
  assert.equal(post.opts.body.data.model, "matter");
  assert.equal(post.opts.body.data.url, URL_OK);

  const body = '{"data":{"id":1},"meta":{"event":"created","webhook_id":10}}';
  assert.deepEqual(h.verify(body, sign("real-secret", body)), {
    webhookId: 10,
    model: "matter",
  });
  assert.equal(h.verify(body, sign("forged", body)), null);
});

test("creates both webhooks after a restart when no secret is recoverable", async () => {
  let h;
  let nextId = 20;
  const api = fakeApi((method, path, opts) => {
    if (method === "GET" && path === "/webhooks.json") {
      // Enabled, but the API did not return the secret.
      return { data: [existing({ shared_secret: undefined })] };
    }
    if (method === "DELETE") return null;
    if (method === "POST") {
      const id = nextId++;
      h.recordHandshake(id, `secret-${id}`);
      return { data: { id, status: "pending" } };
    }
    if (method === "PUT") {
      const id = Number(path.split("/")[2]);
      if (opts.headers["X-Hook-Secret"] === `secret-${id}`) return null;
      throw httpError(422);
    }
    throw new Error(`unexpected ${method} ${path}`);
  });
  h = hooks(api);
  const results = await h.ensure();
  assert.deepEqual(
    results.map((r) => r.action),
    ["deleted", "created", "created"],
  );
  assert.equal(h.activeCount(), 2);
  const billPost = api.calls.filter((c) => c.method === "POST")[1];
  assert.equal(billPost.opts.body.data.model, "bill");
  assert.deepEqual(billPost.opts.body.data.events, ["updated"]);
  assert.equal(billPost.opts.body.data.fields, "id,state");
});

test("a handshake matching the API's shared_secret is echoed and confirmed without activate", async () => {
  let h;
  let echoed = null;
  const api = fakeApi((method, path) => {
    if (method === "GET" && path === "/webhooks.json") {
      return { data: [existing({ id: 2, model: "bill" })] };
    }
    if (method === "POST") {
      // The create response arrives first; the handshake right after it.
      setImmediate(() => {
        echoed = h.recordHandshake(30, "shared-30");
      });
      return {
        data: { id: 30, status: "pending", shared_secret: "shared-30" },
      };
    }
    throw new Error(`unexpected ${method} ${path}`);
  });
  h = hooks(api, {
    handshakeWaitMs: 1000,
    sleep: () => new Promise((r) => setImmediate(r)),
    now: (() => {
      let t = NOW;
      return () => (t += 1);
    })(),
  });
  const results = await h.ensure();
  assert.equal(echoed, true);
  assert.equal(results[0].action, "created");
  assert.ok(!api.calls.some((c) => c.method === "PUT"));
});

test("an unconfirmed webhook is reported, not trusted", async () => {
  const api = fakeApi((method, path) => {
    if (method === "GET" && path === "/webhooks.json") {
      return { data: [existing({ id: 2, model: "bill" })] };
    }
    if (method === "POST") return { data: { id: 40, status: "pending" } };
    throw new Error(`unexpected ${method} ${path}`);
  });
  const errors = [];
  const h = hooks(api, {
    log: { info() {}, warn() {}, error: (o) => errors.push(o) },
  });
  const results = await h.ensure();
  assert.equal(results[0].action, "unconfirmed");
  assert.equal(errors.length, 1);
  assert.equal(h.activeCount(), 1);
});

test("recordHandshake ignores bad ids, oversized secrets and floods", async () => {
  let h;
  let checked = false;
  const api = fakeApi((method, path) => {
    if (method === "GET" && path === "/webhooks.json") {
      return { data: [existing({ id: 2, model: "bill" })] };
    }
    if (method === "POST") {
      // Inside the creation window: junk is still refused, and a flood of
      // ids is capped.
      assert.equal(h.recordHandshake("abc", "s"), false);
      assert.equal(h.recordHandshake(-1, "s"), false);
      assert.equal(h.recordHandshake(1, ""), false);
      assert.equal(h.recordHandshake(1, "x".repeat(600)), false);
      for (let i = 100; i < 150; i++) h.recordHandshake(i, "flood");
      checked = true;
      return { data: { id: 50, status: "pending" } };
    }
    if (method === "PUT") throw httpError(422);
    throw new Error(`unexpected ${method} ${path}`);
  });
  h = hooks(api);
  await h.ensure();
  assert.equal(checked, true);
  // Only the first ten flood ids were tried, none of them is id 50, and
  // nothing became a signing secret from a handshake alone.
  assert.ok(!api.calls.some((c) => c.method === "PUT"));
  assert.equal(h.activeCount(), 1);
});

test("a handshake outside a creation window is not recorded", async () => {
  let created = false;
  let h;
  const api = fakeApi((method, path, opts) => {
    if (method === "GET" && path === "/webhooks.json") {
      return { data: [existing({ id: 2, model: "bill" })] };
    }
    if (method === "POST") {
      created = true;
      return { data: { id: 60, status: "pending" } };
    }
    if (method === "PUT") {
      return opts.headers["X-Hook-Secret"] === "early"
        ? null
        : (() => {
            throw httpError(422);
          })();
    }
    throw new Error(`unexpected ${method} ${path}`);
  });
  h = hooks(api);
  // Sent before any webhook is being created: dropped.
  assert.equal(h.recordHandshake(60, "early"), false);
  const results = await h.ensure();
  assert.equal(created, true);
  assert.equal(results[0].action, "unconfirmed");
});

test("overlapping ensure calls share one run", async () => {
  let lists = 0;
  const api = fakeApi((method) => {
    if (method === "GET") {
      lists++;
      return { data: [existing({}), existing({ id: 2, model: "bill" })] };
    }
    throw new Error("unexpected");
  });
  const h = hooks(api);
  await Promise.all([h.ensure(), h.ensure()]);
  assert.equal(lists, 1);
});
