import { test, expect } from "./fixtures.js";

// Michael, "Website Feedback & More" (2026-04-18): "Complimentary" over
// "Free", which "sounds more promotional mass market... maybe use it only
// once." The one "Free" left, the homepage hero's booking button, went with
// self-booking.
const PAGES = [
  "/index.html",
  "/services.html",
  "/estate-planning.html",
  "/living-trusts.html",
  "/probate.html",
  "/trust-administration.html",
  "/bay-area-virtual.html",
  "/about.html",
  "/process.html",
  "/results.html",
  "/faq.html",
  "/contact.html",
  "/what-to-expect.html",
  "/thank-you.html",
  "/booking-confirmed.html",
  "/privacy-policy.html",
  "/disclaimer.html",
  "/attorney-advertising.html",
];

test("'free' appears nowhere on the site", async ({ page }) => {
  const counts = {};
  for (const path of PAGES) {
    await page.goto(path);
    const html = await page.content();
    counts[path] = (html.match(/\bfree\b/gi) || []).length;
  }
  expect(counts).toEqual(Object.fromEntries(PAGES.map((p) => [p, 0])));
});

test("the nav button requests a consultation through the contact form", async ({
  page,
}) => {
  await page.goto("/index.html");
  const cta = page.locator("#nav .nav-cta");
  // Short here by necessity; see the note in partials/nav.html.
  await expect(cta).toHaveText("Request a consultation");
  await expect(cta).toHaveAttribute("href", "contact.html#message");
  await expect(cta).not.toHaveAttribute("target", /.+/);
  await expect(page.locator("#book")).toHaveCount(0);
});

// Self-booking is gone: every consultation CTA is a request through the
// form on contact.html#message. booking-confirmed.html stays reachable from
// the link Michael emails, so only its wording is exempt.
test('no built page links to calendly.com or says "Book a"', async ({
  page,
}) => {
  for (const path of PAGES) {
    await page.goto(path);
    await expect(
      page.locator('a[href*="calendly.com"]'),
      `${path} links to calendly.com`,
    ).toHaveCount(0);
  }
  for (const path of PAGES.filter((p) => p !== "/booking-confirmed.html")) {
    await page.goto(path);
    const text = await page.locator("main").innerText();
    expect(text, `${path} still offers self-booking`).not.toMatch(
      /\bbook (a|your) (free |complimentary )?consult/i,
    );
  }
});
