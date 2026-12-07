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
  assert.ok(text.includes("Hi Jane,"));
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
