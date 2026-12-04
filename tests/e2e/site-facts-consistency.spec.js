import { readFileSync } from "node:fs";
import { test, expect } from "./fixtures.js";
import { CONSULT_MINUTES } from "../../public/js/consultation.js";

// Facts that used to be typed out on several pages and drifted apart: the
// consultation length (#92 fixed "45-60 minutes" on three pages) and the
// meeting options (#94 fixed "office, home, or remote" in three places).
// The length now comes from public/js/consultation.js; the meeting options
// are worded per sentence, so this spec guards against the old variants.

const PAGES = [
  "/index.html",
  "/services.html",
  "/process.html",
  "/results.html",
  "/faq.html",
  "/what-to-expect.html",
  "/contact.html",
  "/thank-you.html",
  "/booking-confirmed.html",
  "/privacy-policy.html",
  "/disclaimer.html",
  "/attorney-advertising.html",
];

const STALE = [
  /45\s*(?:-|–|to)\s*60\s*min/i,
  /\bZoom\b/,
  /Google Meet/i,
  /\bremotely\b/i,
  /your home, or remote/i,
];

test.describe("Shared site facts stay consistent", () => {
  for (const path of PAGES) {
    test(`${path} has no stale meeting facts or unsubstituted tokens`, async ({
      page,
    }) => {
      await page.goto(path);
      const text = await page.locator("body").innerText();
      for (const pattern of STALE) {
        expect(text, `${path} matches ${pattern}`).not.toMatch(pattern);
      }
      expect(await page.content(), path).not.toContain("{{");
    });
  }

  test("pages that state the consultation length use the shared value", async ({
    page,
  }) => {
    const expected = {
      "/index.html": `${CONSULT_MINUTES}-Minute Consultation`,
      "/process.html": `${CONSULT_MINUTES} minutes`,
      "/what-to-expect.html": `takes ${CONSULT_MINUTES} minutes`,
      "/booking-confirmed.html": `${CONSULT_MINUTES}-minute`,
    };
    for (const [path, phrase] of Object.entries(expected)) {
      await page.goto(path);
      await expect(page.locator("main"), path).toContainText(phrase);
    }
  });

  test("the guided tour takes the length from the shared module", () => {
    const source = readFileSync("public/js/onboarding-tour.js", "utf8");
    expect(source).toContain('from "./consultation.js"');
    for (const pattern of STALE) {
      expect(source).not.toMatch(pattern);
    }
  });
});
