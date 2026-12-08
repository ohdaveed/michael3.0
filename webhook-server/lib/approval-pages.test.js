"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  renderConfirmPage,
  renderResultPage,
  buildApprovalNotice,
} = require("./approval-pages");

const LEAD = {
  itemId: "9",
  firstName: "<i>Jane</i>",
  lastName: "Doe",
  email: "jane@example.com",
  service: "Will & Trust",
};

test("confirm page escapes the client's name and service", () => {
  const html = renderConfirmPage({
    lead: LEAD,
    action: "/approve/9?exp=1&sig=ab",
  });
  assert.ok(html.includes("&lt;i&gt;Jane&lt;/i&gt; Doe"));
  assert.ok(html.includes("Will &amp; Trust"));
  assert.ok(!html.includes("<i>Jane</i>"));
});

test("confirm page form posts to the given action", () => {
  const html = renderConfirmPage({
    lead: LEAD,
    action: "/approve/9?exp=1&sig=ab",
  });
  assert.match(
    html,
    /<form method="post" action="\/approve\/9\?exp=1&amp;sig=ab">/,
  );
  assert.match(html, /<button type="submit">/);
});

test("pages include robots noindex and are full documents", () => {
  for (const html of [
    renderConfirmPage({ lead: LEAD, action: "/approve/9" }),
    renderResultPage({ title: "Sent", message: "Done <now>" }),
  ]) {
    assert.ok(html.startsWith("<!DOCTYPE html>"));
    assert.ok(html.includes('<meta name="robots" content="noindex">'));
  }
  assert.ok(
    renderResultPage({ title: "Sent", message: "Done <now>" }).includes(
      "Done &lt;now&gt;",
    ),
  );
});

test("approval notice with an approve URL links it, escaped", () => {
  const url = "https://x.up.railway.app/approve/9?exp=1&sig=ab";
  const { text, html } = buildApprovalNotice({ approveUrl: url });
  assert.ok(text.some((l) => l.includes(url)));
  assert.ok(
    html.includes('href="https://x.up.railway.app/approve/9?exp=1&amp;sig=ab"'),
  );
});

test("approval notice without an item says to send the link by hand", () => {
  const { text, html } = buildApprovalNotice({ approveUrl: null });
  assert.ok(text.join("\n").includes("send the booking link by hand"));
  assert.ok(html.includes("send the booking link by hand"));
});

test("approval notice for an automatic send says so and has no approve link", () => {
  const { text, html } = buildApprovalNotice({
    approveUrl: null,
    auto: { status: "sent" },
  });
  assert.ok(text.join("\n").includes("sent automatically"));
  assert.ok(!html.includes("/approve/"));
});

test("approval notice for an already-sent lead names the date", () => {
  const { text } = buildApprovalNotice({
    approveUrl: null,
    auto: { status: "already-sent", sentAt: "2026-12-06T10:00:00.000Z" },
  });
  assert.ok(text.join("\n").includes("2026-12-06T10:00:00.000Z"));
});

test("approval notice for a failed automatic send alerts and still offers Approve", () => {
  const url = "https://x.up.railway.app/approve/9?exp=1&sig=ab";
  const { text } = buildApprovalNotice({
    approveUrl: url,
    auto: { status: "failed" },
  });
  const joined = text.join("\n");
  assert.ok(joined.includes("could not be sent automatically"));
  assert.ok(joined.includes(url));
});

test("approval notice for a wrong-stage lead names the stage and has no approve link", () => {
  const { text, html } = buildApprovalNotice({
    approveUrl: null,
    auto: { status: "wrong-stage", lead: { stage: "Engaged (Accepted)" } },
  });
  const joined = text.join("\n");
  assert.ok(joined.includes('"Engaged (Accepted)"'));
  assert.ok(joined.includes("not sent"));
  assert.ok(!html.includes("/approve/"));
});
