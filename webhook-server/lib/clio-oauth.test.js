"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  signState,
  verifyState,
  buildAuthorizeUrl,
  exchangeCode,
  refreshAccessToken,
} = require("./clio-oauth");

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function fakeFetch(res) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    return res;
  };
  fn.calls = calls;
  return fn;
}

test("a signed state verifies with the same secret", () => {
  const state = signState("secret", 1_000);
  assert.equal(verifyState("secret", state, 2_000), true);
});

test("a state signed with another secret is rejected", () => {
  const state = signState("other", 1_000);
  assert.equal(verifyState("secret", state, 2_000), false);
});

test("an expired state is rejected", () => {
  const state = signState("secret", 0);
  assert.equal(verifyState("secret", state, 16 * 60 * 1000), false);
});

test("a tampered or malformed state is rejected", () => {
  const [exp, nonce, sig] = signState("secret", 1_000).split(".");
  assert.equal(verifyState("secret", `${exp}.${nonce}x.${sig}`, 2_000), false);
  assert.equal(verifyState("secret", `${exp}.${nonce}.zz`, 2_000), false);
  assert.equal(verifyState("secret", "", 2_000), false);
  assert.equal(verifyState("secret", undefined, 2_000), false);
});

test("buildAuthorizeUrl targets Clio's US authorize endpoint", () => {
  const url = new URL(
    buildAuthorizeUrl({
      clientId: "cid",
      redirectUri: "https://example.com/oauth/clio/callback",
      state: "s1",
    }),
  );
  assert.equal(
    url.origin + url.pathname,
    "https://app.clio.com/oauth/authorize",
  );
  assert.equal(url.searchParams.get("response_type"), "code");
  assert.equal(url.searchParams.get("client_id"), "cid");
  assert.equal(
    url.searchParams.get("redirect_uri"),
    "https://example.com/oauth/clio/callback",
  );
  assert.equal(url.searchParams.get("state"), "s1");
  assert.equal(url.searchParams.get("redirect_on_decline"), "true");
});

test("exchangeCode posts the authorization_code grant as a form", async () => {
  const f = fakeFetch(
    response(200, {
      access_token: "at",
      refresh_token: "rt",
      expires_in: 2592000,
    }),
  );
  const body = await exchangeCode({
    clientId: "cid",
    clientSecret: "cs",
    code: "c1",
    redirectUri: "https://example.com/cb",
    fetchImpl: f,
  });
  assert.equal(body.refresh_token, "rt");
  const { url, init } = f.calls[0];
  assert.equal(url, "https://app.clio.com/oauth/token");
  assert.equal(init.method, "POST");
  assert.equal(
    init.headers["Content-Type"],
    "application/x-www-form-urlencoded",
  );
  const form = new URLSearchParams(init.body);
  assert.equal(form.get("grant_type"), "authorization_code");
  assert.equal(form.get("client_id"), "cid");
  assert.equal(form.get("client_secret"), "cs");
  assert.equal(form.get("code"), "c1");
  assert.equal(form.get("redirect_uri"), "https://example.com/cb");
});

test("refreshAccessToken posts the refresh_token grant", async () => {
  const f = fakeFetch(response(200, { access_token: "at2" }));
  const body = await refreshAccessToken({
    clientId: "cid",
    clientSecret: "cs",
    refreshToken: "rt",
    fetchImpl: f,
  });
  assert.equal(body.access_token, "at2");
  const form = new URLSearchParams(f.calls[0].init.body);
  assert.equal(form.get("grant_type"), "refresh_token");
  assert.equal(form.get("refresh_token"), "rt");
});

test("a failed token request throws with the status and no body", async () => {
  const f = fakeFetch(
    response(400, { error: "invalid_grant", detail: "rt-secret" }),
  );
  await assert.rejects(
    refreshAccessToken({
      clientId: "c",
      clientSecret: "s",
      refreshToken: "r",
      fetchImpl: f,
    }),
    (err) => {
      assert.equal(err.status, 400);
      assert.doesNotMatch(err.message, /rt-secret|invalid_grant/);
      return true;
    },
  );
});

test("a token response without access_token throws", async () => {
  const f = fakeFetch(response(200, {}));
  await assert.rejects(
    refreshAccessToken({
      clientId: "c",
      clientSecret: "s",
      refreshToken: "r",
      fetchImpl: f,
    }),
    /no access_token/,
  );
});
