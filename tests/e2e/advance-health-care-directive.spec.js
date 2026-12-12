import { test, expect } from "./fixtures.js";
import { AHCD_PRICE, AHCD_PRICE_DISPLAY } from "../../public/js/pricing.js";

const PATH = "/advance-health-care-directive.html";
const CANONICAL = "https://www.lehr-law.com/advance-health-care-directive.html";

test.describe("Advance Health Care Directive guide", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(PATH);
  });

  test("renders title, one h1 and the canonical URL", async ({ page }) => {
    await expect(page).toHaveTitle(/Advance Health Care Directive/);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      CANONICAL,
    );
  });

  // The page sits behind a login (public/.htaccess) until Michael approves
  // its statements of law. Drop this test when the noindex comes off.
  test("is noindex while it is a private preview", async ({ page }) => {
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/,
    );
  });

  test("shows the price from pricing.js", async ({ page }) => {
    await expect(page.locator("main")).toContainText(AHCD_PRICE_DISPLAY);
  });

  test("CTA requests an advance health care directive consultation", async ({
    page,
  }) => {
    const cta = page.locator(
      'main a[data-cta="request-consult"][href="contact.html?service=ADVANCE_HEALTH_CARE_DIRECTIVE#message"]',
    );
    expect(await cta.count()).toBeGreaterThanOrEqual(1);
  });

  test("JSON-LD parses and carries the FAQ and the offer price", async ({
    page,
  }) => {
    const blocks = await page
      .locator('script[type="application/ld+json"]')
      .allTextContents();
    expect(blocks.length).toBeGreaterThan(0);
    const nodes = blocks.flatMap((b) => {
      const json = JSON.parse(b);
      return json["@graph"] ?? [json];
    });

    const faq = nodes.find((n) => n["@type"] === "FAQPage");
    expect(faq.mainEntity.length).toBeGreaterThanOrEqual(4);
    expect(faq.mainEntity.length).toBeLessThanOrEqual(6);
    const visibleQuestions = await page
      .locator(".faq-question span")
      .allTextContents();
    expect(visibleQuestions.map((q) => q.replace(/\s+/g, " ").trim())).toEqual(
      faq.mainEntity.map((q) => q.name),
    );
    const visibleAnswers = await page.locator(".faq-answer").allTextContents();
    expect(visibleAnswers.map((a) => a.replace(/\s+/g, " ").trim())).toEqual(
      faq.mainEntity.map((q) => q.acceptedAnswer.text),
    );

    const service = nodes.find((n) => n["@type"] === "Service");
    expect(service.offers.price).toBe(AHCD_PRICE);
  });

  test("carries no booking link", async ({ page }) => {
    await expect(page.locator('a[href*="calendly.com"]')).toHaveCount(0);
  });
});
