"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { buildLeadAckEmail, REPLY_TIME } = require("./lead-ack");

const BOOKING_URL = "https://calendly.com/lehrlaw/estate-planning-consultation";

test("buildLeadAckEmail includes the what-to-expect link and booking link in both bodies", () => {
  const { subject, text, html } = buildLeadAckEmail({
    firstName: "Jane",
    service: "Will Only",
    bookingUrl: BOOKING_URL,
  });
  assert.ok(subject.length > 0);
  for (const body of [text, html]) {
    assert.ok(body.includes("https://www.lehr-law.com/what-to-expect.html"));
    assert.ok(body.includes(BOOKING_URL));
  }
  assert.ok(text.includes("Hi Jane,"));
  assert.ok(text.includes("Will Only"));
});

test("buildLeadAckEmail handles a missing first name and unspecified service", () => {
  const { text } = buildLeadAckEmail({
    firstName: "",
    service: "(not specified)",
    bookingUrl: BOOKING_URL,
  });
  assert.ok(text.includes("Hello,"));
  assert.ok(!text.includes("(not specified)"));
  assert.ok(text.includes("Your message has been received."));
});

test("buildLeadAckEmail escapes HTML in form-supplied values", () => {
  const { html } = buildLeadAckEmail({
    firstName: '<img src=x onerror=alert(1)>"Jane"',
    service: "Will Only",
    bookingUrl: BOOKING_URL,
  });
  assert.ok(!html.includes("<img"));
  assert.ok(html.includes("&lt;img"));
  assert.ok(html.includes("&quot;Jane&quot;"));
});

test("buildLeadAckEmail does not create an attorney-client relationship claim and warns about confidential detail", () => {
  const { text } = buildLeadAckEmail({
    firstName: "Jane",
    service: "Will Only",
    bookingUrl: BOOKING_URL,
  });
  assert.ok(text.includes("does not create an attorney-client"));
  assert.ok(text.includes("confidential"));
});

// The site's copy lives in public/js/reply-time.js, which this service cannot
// import. Read it as text so the email cannot promise a different reply time
// from the website. Runs in CI, where the whole repo is checked out.
test("REPLY_TIME matches the site's public/js/reply-time.js", () => {
  const siteFile = fs.readFileSync(
    path.join(__dirname, "../../public/js/reply-time.js"),
    "utf8",
  );
  const match = siteFile.match(/export const REPLY_TIME = "([^"]+)";/);
  assert.ok(match, "public/js/reply-time.js no longer exports REPLY_TIME");
  assert.equal(REPLY_TIME, match[1]);
});

test("buildLeadAckEmail states REPLY_TIME in both bodies", () => {
  const { text, html } = buildLeadAckEmail({
    firstName: "Jane",
    service: "Will Only",
    bookingUrl: BOOKING_URL,
  });
  for (const body of [text, html]) {
    assert.ok(body.includes(`replies within ${REPLY_TIME}.`));
  }
});
