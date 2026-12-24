import { readFileSync } from "node:fs";
import { test, expect } from "./fixtures.js";
import {
  CONSULT_MINUTES,
  MEETING_OPTIONS,
} from "../../public/js/consultation.js";
import { TRAVEL_FEE_DISPLAY } from "../../public/js/pricing.js";

// Facts that used to be typed out on several pages and drifted apart: the
// consultation length (#92 fixed "45-60 minutes" on three pages) and the
// meeting options (#94 fixed "office, home, or remote" in three places).
// Consultations are remote only: phone, Zoom, or Microsoft Teams (in person
// by arrangement was dropped on 2026-12-04).
// Both the length and the meeting options now come from
// public/js/consultation.js ({{CONSULT_MINUTES}}, {{MEETING_OPTIONS}}); this
// spec also guards against the old variants, including in-person meetings.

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
  /Google Meet/i,
  /\bremotely\b/i,
  /your home, or remote/i,
  // Probate duration: the site states the statutory deadlines (Prob. Code
  // §§ 9100, 12200), not a rule-of-thumb range.
  /12\s*(?:-|–|to)\s*18\s*months/i,
  /9\s*(?:-|–|to)\s*18\s*months/i,
  // Consultations are remote only.
  /in person by arrangement/i,
  /meet in person/i,
  // Signing is at the office; home or bedside is the paid travel option.
  /office or your home/i,
];

// A page that names Microsoft Teams as a way to meet must name them all.
function meetingOptionsProblem(bodyText, path) {
  const text = bodyText.replace(/\s+/g, " ");
  if (!/Microsoft Teams/i.test(text)) return null;
  const missing = [/phone/i, /Zoom/i].filter((re) => !re.test(text));
  return missing.length ? `${path} is missing ${missing.join(", ")}` : null;
}

test.describe("Shared site facts stay consistent", () => {
  // Several tests here visit all 17 pages in one test; under the full
  // suite's parallel load on the dev server that can pass 30s.
  test.describe.configure({ timeout: 60_000 });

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

  test("every stated office suite includes the A1063 unit", async ({
    page,
  }) => {
    for (const path of PAGES) {
      await page.goto(path);
      // Whole document, so the JSON-LD addresses are covered too. The Maps
      // link writes "Suite+1400" and is left as a building search.
      const html = (await page.content()).replace(/\s+/g, " ");
      const suites = html.match(/Suite 1400( A1063)?/g) ?? [];
      expect(suites.length, path).toBeGreaterThan(0);
      for (const suite of suites) expect(suite, path).toBe("Suite 1400 A1063");
    }
  });

  test("pages that state the consultation length use the shared value", async ({
    page,
  }) => {
    const expected = {
      "/index.html": `${CONSULT_MINUTES}-minute consultation`,
      "/process.html": `${CONSULT_MINUTES} minutes`,
      "/what-to-expect.html": `takes ${CONSULT_MINUTES} minutes`,
      "/booking-confirmed.html": `${CONSULT_MINUTES}-minute`,
      "/estate-planning.html": `${CONSULT_MINUTES}-minute`,
      "/living-trusts.html": `${CONSULT_MINUTES}-minute`,
      "/probate.html": `${CONSULT_MINUTES}-minute`,
      "/trust-administration.html": `${CONSULT_MINUTES}-minute`,
      "/bay-area-virtual.html": `${CONSULT_MINUTES}-minute`,
    };
    for (const [path, phrase] of Object.entries(expected)) {
      await page.goto(path);
      await expect(page.locator("main"), path).toContainText(phrase);
    }
  });

  test("every page that lists meeting options lists all three", async ({
    page,
  }) => {
    const problems = [];
    for (const path of PAGES) {
      await page.goto(path);
      problems.push(
        meetingOptionsProblem(await page.locator("body").innerText(), path),
      );
    }
    expect(problems.filter(Boolean)).toEqual([]);
  });

  test("the guided tour takes the length from the shared module", () => {
    const source = readFileSync("public/js/onboarding-tour.js", "utf8");
    expect(source).toContain('from "./consultation.js"');
    expect(source).toContain("MEETING_OPTIONS");
    for (const pattern of STALE) {
      expect(source).not.toMatch(pattern);
    }
  });

  test("pages take the meeting options from the shared value", async ({
    page,
  }) => {
    for (const path of [
      "/index.html",
      "/process.html",
      "/faq.html",
      "/services.html",
      "/contact.html",
      "/booking-confirmed.html",
      "/estate-planning.html",
      "/living-trusts.html",
      "/probate.html",
      "/trust-administration.html",
      "/bay-area-virtual.html",
    ]) {
      await page.goto(path);
      await expect(page.locator("main"), path).toContainText(MEETING_OPTIONS);
    }
  });

  test("llms.txt takes the meeting options from the shared value", () => {
    // llms.txt is generated only at build time, so check its template.
    const config = readFileSync("vite.config.js", "utf8");
    const line = config.split("\n").find((l) => l.startsWith("- Meetings:"));
    expect(line).toContain("${MEETING_OPTIONS}");
  });

  test("the hospital travel fee is stated the same way wherever it appears", async ({
    page,
  }) => {
    for (const path of [
      "/services.html",
      "/what-to-expect.html",
      "/process.html",
      "/contact.html",
      "/estate-planning.html",
      "/bay-area-virtual.html",
      // Last: the FAQPage schema check below reads the page left loaded.
      "/faq.html",
    ]) {
      await page.goto(path);
      const text = (await page.locator("main").textContent()).replace(
        /\s+/g,
        " ",
      );
      expect(text, path).toContain(`${TRAVEL_FEE_DISPLAY} flat`);
      expect(text, path).toContain("10 miles of San Francisco");
      expect(text, path).toMatch(/fee agreement is signed/);
    }

    // The FAQPage schema carries the same answer as the visible FAQ.
    const answers = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((els) =>
        els
          .map((el) => JSON.parse(el.textContent))
          .filter((s) => s["@type"] === "FAQPage")
          .flatMap((s) => s.mainEntity),
      );
    const travel = answers.find((q) => /travel to a hospital/.test(q.name));
    expect(travel.acceptedAnswer.text).toContain(
      `a ${TRAVEL_FEE_DISPLAY} flat fee is charged`,
    );
    await expect(page.locator("#hospital-travel .faq-answer")).toContainText(
      `a ${TRAVEL_FEE_DISPLAY} flat fee is charged`,
    );

    await page.goto("/contact.html");
    await expect(page.locator("main")).toContainText("By appointment only");
  });
});
