import { readdirSync } from "node:fs";
import { test, expect } from "./fixtures.js";
import { ADDITIONAL_DEED_PRICE_DISPLAY } from "../../public/js/pricing.js";

// preview-*.html: drafts of public pages behind the login in public/.htaccess
// while Michael reviews them. Built from whatever preview files exist, so
// deleting one after its change ships needs no edit here.
const PREVIEWS = readdirSync(new URL("../../public/", import.meta.url)).filter(
  (f) => /^preview-[a-z0-9-]+\.html$/.test(f),
);

for (const file of PREVIEWS) {
  test.describe(file, () => {
    test.beforeEach(async ({ page }) => {
      await page.goto(`/${file}`);
    });

    test("is noindex and canonical to itself", async ({ page }) => {
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
        "content",
        "noindex, nofollow",
      );
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        "href",
        `https://www.lehr-law.com/${file}`,
      );
    });

    test("shows the preview note below the fixed nav", async ({ page }) => {
      const banner = page.locator(".preview-banner");
      await expect(banner).toBeVisible();
      await expect(banner).toContainText("Private preview, not public.");
      const nav = await page.locator("#nav").boundingBox();
      const text = await banner.locator("p").boundingBox();
      expect(text.y).toBeGreaterThanOrEqual(nav.y + nav.height);
    });
  });
}

test("the deed fee previews quote the price from pricing.js", async ({
  page,
}) => {
  for (const file of [
    "preview-home.html",
    "preview-services.html",
    "preview-estate-planning.html",
    "preview-living-trusts.html",
    "preview-faq.html",
  ]) {
    await page.goto(`/${file}`);
    await expect(page.locator("main")).toContainText(
      `${ADDITIONAL_DEED_PRICE_DISPLAY}`,
    );
  }
});

test("why-probate sits right above the fee estimator on the home preview", async ({
  page,
}) => {
  await page.goto("/preview-home.html");
  const next = await page
    .locator("#why-probate")
    .evaluate((el) => el.nextElementSibling?.id);
  expect(next).toBe("probate-cost");
});

// The three questions Michael is reviewing (getting started, guardians, a
// home at death), each in the group it will join on faq.html.
test("the FAQ preview adds three questions to their groups and the schema", async ({
  page,
}) => {
  await page.goto("/preview-faq.html");
  const groups = await page
    .locator(".faq-group")
    .evaluateAll((gs) =>
      Object.fromEntries(
        gs.map((g) => [
          g.querySelector("h2").textContent.trim(),
          [...g.querySelectorAll(".faq-item")].map((i) => i.id),
        ]),
      ),
    );
  expect(groups["Trusts & Wills"].at(-1)).toBe("guardian-for-children");
  expect(groups["Cost, Timing & Updates"].at(-1)).toBe("getting-started");
  expect(groups.Probate.at(-1)).toBe("home-at-death");

  const visible = await page
    .locator(".faq-question span")
    .evaluateAll((spans) =>
      spans.map((s) => s.textContent.replace(/\s+/g, " ").trim()),
    );
  expect(visible).toHaveLength(15);
  const schema = await page
    .locator('script[type="application/ld+json"]')
    .evaluateAll((scripts) =>
      scripts
        .map((s) => JSON.parse(s.textContent))
        .find((s) => s["@type"] === "FAQPage")
        .mainEntity.map((q) => q.name),
    );
  expect(schema.toSorted()).toEqual(visible.toSorted());
});
