"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { buildLeadAckEmail, REPLY_TIME } = require("./lead-ack");
const { buildBookingInviteEmail } = require("./booking-invite");

test("buildLeadAckEmail includes the what-to-expect link in both bodies", () => {
  const { subject, text, html } = buildLeadAckEmail({
    firstName: "Jane",
    service: "Will Only",
  });
  assert.ok(subject.length > 0);
  for (const body of [text, html]) {
    assert.ok(body.includes("https://www.lehr-law.com/what-to-expect.html"));
  }
  assert.ok(text.includes("Hello Jane,"));
  assert.ok(!text.includes("Hi Jane,"));
  assert.ok(text.includes("Thank you for reaching out."));
  assert.ok(text.includes("Michael has received your consultation request."));
});

test("buildLeadAckEmail contains no booking link and says Michael sends scheduling to good-fit matters", () => {
  const { text, html } = buildLeadAckEmail({
    firstName: "A",
    service: "Will Only",
  });
  for (const body of [text, html]) {
    assert.ok(!/calendly|book a free consultation/i.test(body));
    assert.equal(body.match(/reads (every|each)/g).length, 1);
    assert.ok(
      body.replace(/\s+/g, " ").includes("reads every request himself"),
    );
    assert.ok(body.includes("a good fit"));
  }
});

test("buildLeadAckEmail handles a missing first name and unspecified service", () => {
  const { text } = buildLeadAckEmail({
    firstName: "",
    service: "(not specified)",
  });
  assert.ok(text.includes("Hello,"));
  assert.ok(!text.includes("(not specified)"));
  assert.ok(text.includes("Michael has received your consultation request."));
});

test("buildLeadAckEmail escapes HTML in form-supplied values", () => {
  const { html } = buildLeadAckEmail({
    firstName: '<img src=x onerror=alert(1)>"Jane"',
    service: "Will Only",
  });
  assert.ok(!html.includes("<img"));
  assert.ok(html.includes("&lt;img"));
  assert.ok(html.includes("&quot;Jane&quot;"));
});

test("client emails use the site's condition for sharing confidential details", () => {
  const flat = (s) => s.replace(/\s+/g, " ");
  const condition = "until Michael has agreed to represent you.";
  const page = fs.readFileSync(
    path.join(__dirname, "../../public/thank-you.html"),
    "utf8",
  );
  assert.ok(flat(page).includes(condition));
  const bookingUrl = "https://calendly.com/d/abc";
  for (const email of [
    buildLeadAckEmail({ firstName: "Jane" }),
    buildLeadAckEmail({ firstName: "Jane", bookingUrl }),
    buildBookingInviteEmail({ firstName: "Jane", bookingUrl }),
  ]) {
    for (const body of [email.text, email.html]) {
      assert.ok(flat(body).includes(condition));
    }
  }
});

test("buildLeadAckEmail does not create an attorney-client relationship claim and warns about confidential detail", () => {
  const { text } = buildLeadAckEmail({
    firstName: "Jane",
    service: "Will Only",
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
  });
  for (const body of [text, html]) {
    assert.ok(body.includes(`replies within ${REPLY_TIME}.`));
  }
});

const BASELINE = require("./fixtures/lead-ack-baseline.json");
const BOOKING_URL = "https://calendly.com/d/abc-123";

test("buildLeadAckEmail output without bookingUrl matches the draft fixture", () => {
  assert.deepEqual(
    buildLeadAckEmail({ firstName: "Jane", service: "Will Only" }),
    BASELINE.withService,
  );
  assert.deepEqual(
    buildLeadAckEmail({ firstName: "", service: "(not specified)" }),
    BASELINE.bare,
  );
});

test("buildLeadAckEmail with bookingUrl links it and drops the reply-time promise", () => {
  const { subject, text, html } = buildLeadAckEmail({
    firstName: "Jane",
    service: "Complete Living Trust Package",
    bookingUrl: BOOKING_URL,
  });
  assert.equal(
    subject,
    "Choose a time for your consultation with Michael Lehr",
  );
  assert.ok(text.includes(BOOKING_URL));
  assert.ok(html.includes(`href="${BOOKING_URL}"`));
  for (const body of [text, html]) {
    assert.ok(!body.includes(REPLY_TIME));
    assert.ok(!body.includes("If your matter is a good fit"));
    assert.ok(body.includes("attorney-client"));
  }
});

test("buildLeadAckEmail escapes the bookingUrl in html", () => {
  const { html } = buildLeadAckEmail({
    firstName: "Jane",
    service: "Complete Living Trust Package",
    bookingUrl: 'https://calendly.com/d/a?x=1&y="2"',
  });
  assert.ok(html.includes("x=1&amp;y=&quot;2&quot;"));
  assert.ok(!html.includes('y="2"'));
});

test("every consultation email says the consultation is complimentary and a fee agreement comes first", () => {
  const { buildBookingInviteEmail } = require("./booking-invite");
  const emails = [
    buildLeadAckEmail({ firstName: "Jane", service: "Will Only" }),
    buildLeadAckEmail({
      firstName: "Jane",
      bookingUrl: "https://calendly.com/d/x",
    }),
    buildBookingInviteEmail({
      firstName: "Jane",
      bookingUrl: "https://calendly.com/d/x",
    }),
  ];
  for (const { text, html } of emails) {
    for (const body of [text, html]) {
      const flat = body.replace(/\s+/g, " ");
      assert.ok(
        flat.includes(
          "The consultation is complimentary, and there is no obligation to proceed.",
        ),
      );
      assert.ok(
        flat.includes(
          "he will provide a written fee agreement before any work begins.",
        ),
      );
    }
  }
});

// Audit #242: booking emails state the consultation's length and format,
// mirrored from public/js/consultation.js, which this service cannot import.
test("CONSULT_MINUTES and MEETING_OPTIONS match the site's public/js/consultation.js", () => {
  const { CONSULT_MINUTES, MEETING_OPTIONS } = require("./lead-ack");
  const site = fs.readFileSync(
    path.join(__dirname, "../../public/js/consultation.js"),
    "utf8",
  );
  const minutes = site.match(/export const CONSULT_MINUTES = (\d+);/);
  const options = site.match(/export const MEETING_OPTIONS = "([^"]+)";/);
  assert.ok(minutes && options, "public/js/consultation.js exports changed");
  assert.equal(CONSULT_MINUTES, Number(minutes[1]));
  assert.equal(MEETING_OPTIONS, options[1]);
});

test("both booking emails state the consultation facts and a plain-link fallback", () => {
  const { buildBookingInviteEmail } = require("./booking-invite");
  const { CONSULT_FACTS } = require("./lead-ack");
  const url = "https://calendly.com/d/x?a=1&b=2";
  for (const email of [
    buildLeadAckEmail({ firstName: "Jane", bookingUrl: url }),
    buildBookingInviteEmail({ firstName: "Jane", bookingUrl: url }),
  ]) {
    assert.ok(email.text.includes(CONSULT_FACTS));
    assert.ok(email.html.includes(CONSULT_FACTS));
    assert.ok(email.html.includes("copy this address into your browser"));
    assert.ok(email.html.includes("https://calendly.com/d/x?a=1&amp;b=2"));
  }
});

test("the plain acknowledgment answers a consultation request, not a message", () => {
  const { subject, text } = buildLeadAckEmail({ firstName: "Jane" });
  assert.equal(subject, "Your consultation request to Michael Lehr");
  assert.ok(text.includes("Requesting a consultation does not create"));
  assert.ok(!/your message|Sending a message/.test(text));
});
