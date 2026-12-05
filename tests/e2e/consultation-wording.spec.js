import { test, expect } from "./fixtures.js";

// Michael, "Website Feedback & More" (2026-04-18): "Complimentary" over
// "Free", which "sounds more promotional mass market... maybe use it only
// once." The one "Free" left is the homepage hero button.
const PAGES = [
  "/index.html",
  "/services.html",
  "/estate-planning.html",
  "/living-trusts.html",
  "/probate.html",
  "/trust-administration.html",
  "/bay-area-virtual.html",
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

test("'free' appears once on the whole site: the homepage hero button", async ({
  page,
}) => {
  const counts = {};
  for (const path of PAGES) {
    await page.goto(path);
    const html = await page.content();
    counts[path] = (html.match(/\bfree\b/gi) || []).length;
  }
  expect(counts).toEqual(
    Object.fromEntries(PAGES.map((p) => [p, p === "/index.html" ? 1 : 0])),
  );
  await page.goto("/index.html");
  await expect(page.locator(".hero")).toContainText(/Book Your Free/i);
});

test("the nav button and booking band say complimentary", async ({ page }) => {
  await page.goto("/index.html");
  await expect(page.locator("#nav")).toContainText(
    /Complimentary Consultation/i,
  );
  await expect(page.locator("#book h2")).toContainText(/Complimentary/);
});
