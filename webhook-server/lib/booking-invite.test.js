"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildBookingInviteEmail } = require("./booking-invite");

const URL_OK = "https://calendly.com/d/abc-123";

test("buildBookingInviteEmail contains the booking URL in text and an escaped href in html", () => {
  const { subject, text, html } = buildBookingInviteEmail({
    firstName: "Jane",
    bookingUrl: 'https://calendly.com/d/a?x=1&y="2"',
  });
  assert.equal(
    subject,
    "Choose a time for your consultation with Michael Lehr",
  );
  assert.ok(text.includes('https://calendly.com/d/a?x=1&y="2"'));
  assert.ok(
    html.includes('href="https://calendly.com/d/a?x=1&amp;y=&quot;2&quot;"'),
  );
});

test("buildBookingInviteEmail greets by first name, escaped", () => {
  const { text, html } = buildBookingInviteEmail({
    firstName: "<b>Ann</b>",
    bookingUrl: URL_OK,
  });
  assert.ok(text.startsWith("Hello <b>Ann</b>,"));
  assert.ok(html.includes("Hello &lt;b&gt;Ann&lt;/b&gt;,"));
  assert.ok(!html.includes("<b>Ann</b>"));
});

test("buildBookingInviteEmail falls back to a neutral greeting when firstName is empty", () => {
  const { text } = buildBookingInviteEmail({
    firstName: "",
    bookingUrl: URL_OK,
  });
  assert.ok(text.startsWith("Hello,"));
});

test("buildBookingInviteEmail keeps the no-relationship note", () => {
  const { text, html } = buildBookingInviteEmail({
    firstName: "Jane",
    bookingUrl: URL_OK,
  });
  assert.ok(text.includes("attorney-client"));
  assert.ok(html.includes("attorney-client"));
});
