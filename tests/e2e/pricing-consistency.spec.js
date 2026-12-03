import { test, expect } from "./fixtures.js";

// The trust package price is quoted on several pages and in the probate
// calculator. They all come from public/js/pricing.js; this guards against a
// page drifting back to a hardcoded figure when the price changes.

const PRICE_PATTERN = /\$\d{1,3}(?:,\d{3})+/;

async function cardPrice(page) {
  await page.goto("/index.html");
  const text = await page
    .locator("#pricing .pricing-card")
    .first()
    .locator(".price-number")
    .textContent();
  const price = text.trim();
  expect(price).toMatch(PRICE_PATTERN);
  return price;
}

function toNumber(price) {
  return Number(price.replace(/[$,]/g, ""));
}

test.describe("Trust package price is consistent everywhere", () => {
  test("calculator label and savings use the pricing card's figure", async ({
    page,
  }) => {
    const price = await cardPrice(page);

    await expect(page.locator(".calc-cost--trust")).toHaveText(price);

    await page.locator("#estateValueInput").fill("800000");
    await page.locator("#calcGoBtn").click();
    // Statutory fee on $800,000 is $38,000 (Probate Code §10810).
    const savings = (38000 - toNumber(price)).toLocaleString("en-US");
    await expect(page.locator("#calcSavings")).toHaveText(
      `$${savings} estimated`,
    );
  });

  for (const path of ["/contact.html", "/services.html"]) {
    test(`${path} quotes the same price`, async ({ page }) => {
      const price = await cardPrice(page);
      await page.goto(path);
      await expect(page.locator("main")).toContainText(`starts at ${price}`);
    });
  }

  test("/services.html matches /index.html standalone prices and preserves deep-link anchors", async ({
    page,
  }) => {
    await page.goto("/index.html");
    const indexPrices = await page
      .locator("#pricing .pricing-value")
      .allTextContents();
    const standalone = indexPrices
      .map((p) => p.trim())
      .filter((p) => p.startsWith("$"));
    expect(standalone).toEqual(["$750+", "$350+", "$250+", "$500+"]);

    await page.goto("/services.html");
    const main = page.locator("main");
    for (const price of standalone) {
      await expect(main).toContainText(price);
    }

    for (const id of [
      "living-trusts",
      "estate-planning",
      "probate-administration",
      "trust-administration",
      "wills-powers-of-attorney",
      "elder-law",
      "funding-checklist",
    ]) {
      await expect(page.locator(`#${id}`)).toHaveCount(1);
    }
  });

  test("FAQ answer and its FAQPage schema quote the same price", async ({
    page,
  }) => {
    const price = await cardPrice(page);
    await page.goto("/faq.html");

    await expect(page.locator("main")).toContainText(
      `Most families pay from ${price}`,
    );

    const schemas = await page
      .locator('script[type="application/ld+json"]')
      .allTextContents();
    const answers = schemas
      .map((s) => JSON.parse(s))
      .filter((s) => s["@type"] === "FAQPage")
      .flatMap((s) => s.mainEntity.map((q) => q.acceptedAnswer.text));
    const quoted = answers.filter((a) => a.includes("Most families pay from"));
    expect(quoted).toHaveLength(1);
    expect(quoted[0]).toContain(`Most families pay from ${price}`);
  });

  test("no page ships an unsubstituted price token", async ({ page }) => {
    for (const path of [
      "/index.html",
      "/contact.html",
      "/services.html",
      "/faq.html",
    ]) {
      await page.goto(path);
      expect(await page.content(), path).not.toContain("{{");
    }
  });
});
