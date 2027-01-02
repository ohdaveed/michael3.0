"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  buildIntakeInviteUrl,
  buildIntakeInviteEmail,
} = require("./intake-invite");

const FORM = "https://form.jotform.com/123";

test("buildIntakeInviteUrl prefills name, email and phone", () => {
  const url = new URL(
    buildIntakeInviteUrl(FORM, {
      firstName: "Jane",
      lastName: "Doe",
      email: "jane+test@example.com",
      phone: "415-555-0100",
    }),
  );
  assert.equal(url.origin + url.pathname, FORM);
  assert.equal(url.searchParams.get("fulllegal[first]"), "Jane");
  assert.equal(url.searchParams.get("fulllegal[last]"), "Doe");
  assert.equal(url.searchParams.get("emailaddress"), "jane+test@example.com");
  assert.equal(url.searchParams.get("cellphone[full]"), "415-555-0100");
});

test("buildIntakeInviteUrl omits empty values and keeps an existing query", () => {
  const url = new URL(
    buildIntakeInviteUrl(`${FORM}?ref=site`, {
      firstName: "",
      lastName: undefined,
      email: "jane@example.com",
    }),
  );
  assert.equal(url.searchParams.get("ref"), "site");
  assert.equal(url.searchParams.get("emailaddress"), "jane@example.com");
  assert.equal(url.searchParams.has("fulllegal[first]"), false);
  assert.equal(url.searchParams.has("cellphone[full]"), false);
});

test("buildIntakeInviteEmail contains the link in both bodies and names the client", () => {
  const intakeUrl = `${FORM}?emailaddress=jane%40example.com`;
  const { subject, text, html } = buildIntakeInviteEmail({
    firstName: "Jane",
    intakeUrl,
  });
  assert.ok(subject.length > 0);
  assert.ok(text.includes("Hello Jane,"));
  assert.ok(text.includes(intakeUrl));
  assert.ok(html.includes("jane%40example.com"));
});

test("buildIntakeInviteEmail handles a missing first name", () => {
  const { text } = buildIntakeInviteEmail({ firstName: "", intakeUrl: FORM });
  assert.ok(text.includes("Hello,"));
});

test("buildIntakeInviteEmail escapes HTML in the name and the link", () => {
  const { html } = buildIntakeInviteEmail({
    firstName: '<img src=x onerror=alert(1)>"Jane"',
    intakeUrl: `${FORM}?a="><script>alert(1)</script>`,
  });
  assert.ok(!html.includes("<img src=x"));
  assert.ok(!html.includes("<script>"));
});

test("the email never asks for Social Security numbers", () => {
  const { text } = buildIntakeInviteEmail({
    firstName: "Jane",
    intakeUrl: FORM,
  });
  assert.match(text, /do not send Social Security numbers/i);
});

test("the email uses no em dashes and shares the sign-off with the other client emails", () => {
  const { subject, text, html } = buildIntakeInviteEmail({
    firstName: "Jane",
    intakeUrl: "https://form.jotform.com/123",
  });
  for (const part of [subject, text, html]) {
    assert.ok(!part.includes("—"));
    assert.ok(!part.includes("&mdash;"));
  }
  assert.equal(subject, "Your estate planning questionnaire from Michael Lehr");
  assert.ok(text.endsWith("Lehr Law · Estate Planning · San Francisco"));
  assert.ok(
    html.includes("Lehr Law &middot; Estate Planning &middot; San Francisco"),
  );
});

test("the email points Social Security numbers to the separate encrypted form", () => {
  const { text, html } = buildIntakeInviteEmail({
    firstName: "Jane",
    intakeUrl: "https://form.jotform.com/123",
  });
  for (const body of [text, html]) {
    const flat = body.replace(/\s+/g, " ");
    // The questionnaire itself is not encrypted, so it keeps save-and-resume.
    assert.ok(!flat.includes("private and encrypted"));
    assert.ok(!flat.includes("in person"));
    assert.ok(flat.includes("save your progress and come back to it"));
    assert.ok(
      flat.includes(
        "Michael will ask for them separately, through an encrypted form.",
      ),
    );
  }
});

test("with ssnUrl the email links the encrypted Social Security number form", () => {
  const ssnUrl =
    "https://form.jotform.com/999?fulllegal%5Bfirst%5D=Jane&emailaddress=a%40b.com";
  const { text, html } = buildIntakeInviteEmail({
    firstName: "Jane",
    intakeUrl: FORM,
    ssnUrl,
  });
  const flat = text.replace(/\s+/g, " ");
  assert.ok(text.includes(ssnUrl));
  assert.ok(
    flat.includes("Enter them in this separate encrypted form instead:"),
  );
  assert.ok(!flat.includes("Michael will ask for them separately"));
  assert.ok(html.includes(ssnUrl.replace(/&/g, "&amp;")));
  assert.ok(!html.includes(`href="${ssnUrl}"`));
});

test("without ssnUrl the email keeps the fallback Social Security sentence", () => {
  const { text, html } = buildIntakeInviteEmail({
    firstName: "Jane",
    intakeUrl: FORM,
  });
  const flat = text.replace(/\s+/g, " ");
  assert.ok(
    flat.includes(
      "Michael will ask for them separately, through an encrypted form.",
    ),
  );
  assert.ok(!flat.includes("separate encrypted form instead"));
  assert.equal((html.match(/<a /g) || []).length, 1);
});

test("buildIntakeInviteUrl carries the signed lead token as lead_id", () => {
  const url = new URL(
    buildIntakeInviteUrl(FORM, { leadToken: "42.1800000000.abc123" }),
  );
  assert.equal(url.searchParams.get("lead_id"), "42.1800000000.abc123");
});

test("buildIntakeInviteUrl omits lead_id when no token is given", () => {
  const url = new URL(buildIntakeInviteUrl(FORM, { email: "a@b.com" }));
  assert.equal(url.searchParams.has("lead_id"), false);
});

test("buildIntakeInviteUrl encodes spaces as %20 instead of + for Jotform prefill", () => {
  const out = buildIntakeInviteUrl(FORM, {
    firstName: "Mary Jane",
    lastName: "Van Der Berg",
  });
  assert.ok(out.includes("Mary%20Jane"));
  assert.ok(out.includes("Van%20Der%20Berg"));
  assert.equal(out.includes("+"), false);
});

// Audit #242: mail clients that block links still get the address.
test("the invite shows the questionnaire address as plain text too", () => {
  const { buildIntakeInviteEmail } = require("./intake-invite");
  const email = buildIntakeInviteEmail({
    firstName: "Jane",
    intakeUrl: "https://form.jotform.com/263411472337050?lead_id=a.b.c",
  });
  assert.ok(email.html.includes("copy this address into your browser"));
});

test("the email says what happens after the questionnaire", () => {
  const { text, html } = buildIntakeInviteEmail({
    firstName: "Jane",
    intakeUrl: "https://form.jotform.com/1",
  });
  for (const part of [text, html]) {
    const flat = part.replace(/\s+/g, " ");
    // The order process.html gives: agreement, questionnaire, drafting.
    assert.ok(flat.includes("Now that your fee agreement is signed"));
    assert.ok(
      flat.includes("go over your answers with you before he starts drafting"),
    );
    assert.ok(!flat.includes("a fee agreement for you to review and sign"));
  }
});
