import { test, expect } from "./fixtures.js";
import {
  TRUST_PACKAGE_PRICE,
  TRUST_PACKAGE_PRICE_DISPLAY,
  TRUST_PACKAGE_COUPLE_PRICE_DISPLAY,
  WILL_ONLY_PRICE,
  POA_PRICE,
  AHCD_PRICE,
  TRUST_AMENDMENT_PRICE,
  ADDITIONAL_DEED_PRICE_DISPLAY,
} from "../../public/js/pricing.js";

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

  for (const path of ["/services.html"]) {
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
    expect(standalone).toEqual(["$795+", "$395+", "$250+", "$595+", "$450"]);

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
      `The full package starts at ${price}`,
    );

    const schemas = await page
      .locator('script[type="application/ld+json"]')
      .allTextContents();
    const answers = schemas
      .map((s) => JSON.parse(s))
      .filter((s) => s["@type"] === "FAQPage")
      .flatMap((s) => s.mainEntity.map((q) => q.acceptedAnswer.text));
    const quoted = answers.filter((a) =>
      a.includes("The full package starts at"),
    );
    expect(quoted).toHaveLength(1);
    expect(quoted[0]).toContain(`The full package starts at ${price}`);
  });

  test("homepage JSON-LD offer catalog uses pricing.js as numbers", async ({
    page,
  }) => {
    await page.goto("/index.html");
    const schemas = await page
      .locator('script[type="application/ld+json"]')
      .allTextContents();
    const firm = schemas
      .map((s) => JSON.parse(s))
      .find((s) => s["@type"] === "LegalService");
    const minPrices = Object.fromEntries(
      firm.hasOfferCatalog.itemListElement
        .filter((offer) => offer.priceSpecification?.minPrice !== undefined)
        .map((offer) => [
          offer.itemOffered.name,
          offer.priceSpecification.minPrice,
        ]),
    );
    expect(minPrices).toEqual({
      "Complete Living Trust Package": TRUST_PACKAGE_PRICE,
      Will: WILL_ONLY_PRICE,
      "Power of Attorney": POA_PRICE,
      "Advance Health Care Directive": AHCD_PRICE,
      "Trust Amendment": TRUST_AMENDMENT_PRICE,
    });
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

// Fee schedule from Michael's reply of 2026-12-04 ("Website pricing: 4 quick
// decisions"): documents "starting at",
// Trust Restatement upon consultation, and his scope sentence. The package
// moved from his $2,495 / $3,795 to $2,950 / $3,950 on 2026-12-12 (David).
test.describe("Michael's December 2026 fee schedule", () => {
  test("the package card shows the individual and couple prices", async ({
    page,
  }) => {
    expect(TRUST_PACKAGE_PRICE_DISPLAY).toBe("$2,950");
    expect(TRUST_PACKAGE_COUPLE_PRICE_DISPLAY).toBe("$3,950");
    await page.goto("/index.html");
    const card = page.locator("#pricing .pricing-card").first();
    await expect(card.locator(".price-number")).toHaveText("$2,950");
    await expect(card).toContainText("$3,950 for a couple");
  });

  test("individual services list Trust Restatement upon consultation", async ({
    page,
  }) => {
    await page.goto("/index.html");
    const item = page.locator("#pricing .pricing-item", {
      hasText: "Trust Restatement",
    });
    await expect(item.locator(".pricing-value")).toHaveText(
      "Upon consultation",
    );
  });

  test("the pricing note carries Michael's scope sentence", async ({
    page,
  }) => {
    await page.goto("/index.html");
    await expect(page.locator("#pricing .pricing-note")).toContainText(
      "Fees vary depending on the scope and complexity of the legal services required.",
    );
  });

  test("services and FAQ quote the couple price too", async ({ page }) => {
    await page.goto("/services.html");
    await expect(page.locator("main")).toContainText("$3,950 for a couple");
    await page.goto("/faq.html");
    await expect(page.locator("main")).toContainText("$3,950 for a couple");
  });
});

// Probate fees from Michael's same reply: he answered with the statutory
// schedule (Probate Code §§10800, 10810) rather than a price, and §10813
// voids any agreement above it, so no page may quote a flat probate figure.
test.describe("Probate fees are set by statute", () => {
  test("the services fee row says so and links to the fee section", async ({
    page,
  }) => {
    await page.goto("/services.html");
    const row = page.locator(".service-fee-row", {
      hasText: "Probate Administration",
    });
    await expect(row.locator(".service-fee-price")).toHaveText(
      "Set by statute",
    );
    await expect(row).not.toContainText("$");
    await expect(row.locator('a[href="#probate-fees"]')).toHaveCount(1);
    await expect(
      page.locator("#probate-administration .practice-fee"),
    ).toHaveText("Fee set by statute");
  });

  test("the homepage pricing list says so", async ({ page }) => {
    await page.goto("/index.html");
    const item = page.locator("#pricing .pricing-item", {
      hasText: "Probate Administration",
    });
    await expect(item.locator(".pricing-value")).toHaveText("Set by statute");
  });

  test("the cost section lists every statutory tier", async ({ page }) => {
    await page.goto("/services.html");
    const rates = page.locator("#probate-fees .probate-rates");
    for (const tier of [
      ["First $100,000", "4%"],
      ["Next $100,000", "3%"],
      ["Next $800,000", "2%"],
      ["Next $9,000,000", "1%"],
      ["Next $15,000,000", "0.5%"],
      ["Above $25,000,000", "Set by the court"],
    ]) {
      await expect(
        rates.locator("tr", { hasText: tier[0] }).locator("td"),
      ).toHaveText(tier[1]);
    }
  });

  test("the $1M example matches the homepage calculator", async ({ page }) => {
    await page.goto("/index.html");
    await page.locator("#estateValueInput").fill("1000000");
    await page.locator("#calcGoBtn").click();
    // The calculator reads "$46,000 minimum"; compare the figure itself.
    const combined = (
      await page.locator("#calcProbateCost").textContent()
    ).match(PRICE_PATTERN)[0];
    expect(combined).toBe("$46,000");

    await page.goto("/services.html");
    const example = page.locator("#probate-fees .probate-example");
    await expect(
      example
        .locator("tr", { hasText: "Combined statutory fees" })
        .locator("td"),
    ).toHaveText(combined);
    await expect(
      example.locator("tr", { hasText: "attorney" }).locator("td"),
    ).toHaveText("$23,000");
    await expect(
      example.locator("tr", { hasText: "executor" }).locator("td"),
    ).toHaveText("$23,000");
  });
});

// One deed transfer is in the package; every further deed is a flat fee
// (2026-12-07). David's 2026-12-12 pricing answers (PLAN.md) dropped the
// "plus county recording fees" wording, so each page that mentions extra
// deeds quotes pricing.js and nothing else.
test.describe("additional deed fee", () => {
  test("is $450 in pricing.js", () => {
    expect(ADDITIONAL_DEED_PRICE_DISPLAY).toBe("$450");
  });

  test("the homepage pricing list shows it", async ({ page }) => {
    await page.goto("/index.html");
    const item = page.locator("#pricing .pricing-item", {
      hasText: "Each Additional Deed",
    });
    await expect(item.locator(".pricing-value")).toHaveText(
      ADDITIONAL_DEED_PRICE_DISPLAY,
    );
    await expect(item).not.toContainText("recording fees");
  });

  for (const path of [
    "/services.html",
    "/estate-planning.html",
    "/living-trusts.html",
    "/faq.html",
  ]) {
    test(`${path} quotes it`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator("main")).toContainText(
        `Each additional ${path === "/estate-planning.html" ? "real estate " : ""}deed is ${ADDITIONAL_DEED_PRICE_DISPLAY}`,
      );
      await expect(page.locator("main")).not.toContainText("recording fees");
    });
  }

  test("the FAQ schema answer matches the visible answer", async ({ page }) => {
    await page.goto("/faq.html");
    const schemas = await page
      .locator('script[type="application/ld+json"]')
      .allTextContents();
    const text = schemas.join(" ");
    expect(text).toContain(
      `Each additional deed is ${ADDITIONAL_DEED_PRICE_DISPLAY}.`,
    );
    expect(text).not.toContain("recording fees");
    expect(text).not.toContain("{{");
  });
});
