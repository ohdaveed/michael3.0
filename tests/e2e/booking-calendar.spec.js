import { test, expect } from "./fixtures.js";

// The homepage shows Michael's Calendly calendar in #book. Tests never reach
// the real calendar: a booking made here would land on his real schedule.
test.describe("On-page booking calendar", () => {
  test.beforeEach(async ({ page }) => {
    await page.context().route(/calendly\.com/, (route) => route.abort());
    await page.goto("/index.html");
  });

  test("shows the calendar section with a lazy Calendly frame", async ({
    page,
  }) => {
    await page.locator("#book").scrollIntoViewIfNeeded();
    await expect(page.locator("#book")).toBeVisible();

    const frame = page.locator("#bookingFrame");
    await expect(frame).toHaveAttribute("loading", "lazy");
    await expect(frame).toHaveAttribute("title", /.+/);
    await expect(frame).toHaveAttribute(
      "src",
      /calendly\.com\/lehrlaw\/estate-planning-consultation\?embed_domain=www\.lehr-law\.com&embed_type=Inline$/,
    );
  });

  test("offers a fallback and a message link", async ({ page }) => {
    await page.locator("#book").scrollIntoViewIfNeeded();

    const fallback = page.locator("#bookingFallback");
    await expect(fallback).toBeVisible();
    await expect(fallback).toHaveAttribute(
      "href",
      /^https:\/\/calendly\.com\//,
    );
    await expect(fallback).toHaveAttribute("target", "_blank");

    const message = page.locator("#bookingMessage");
    await expect(message).toBeVisible();
    await expect(message).toHaveAttribute("href", "contact.html#contact");
  });

  test("in-page booking links point at #book", async ({ page }) => {
    const links = page.locator('main [data-cta="book-consult"]');
    expect(await links.count()).toBeGreaterThan(0);
    for (const link of await links.all()) {
      await expect(link).toHaveAttribute("href", "#book");
      await expect(link).not.toHaveAttribute("target", /.*/);
    }
  });

  test("hero link moves focus into #book", async ({ page }) => {
    await page.locator('.hero [data-cta="book-consult"]').focus();
    await page.keyboard.press("Enter");
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.id))
      .toBe("book");
  });

  test("no horizontal scroll at 390px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("#book").scrollIntoViewIfNeeded();
    const scrollWidth = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(scrollWidth).toBeLessThanOrEqual(390);
  });

  test("sticky pill hides while the calendar is on screen", async ({
    page,
  }) => {
    await page.locator("#about").evaluate((el) => el.scrollIntoView());
    await expect(page.locator("#stickyCta")).toHaveClass(/visible/);
    await page.locator("#book").evaluate((el) => el.scrollIntoView());
    await expect(page.locator("#stickyCta")).not.toHaveClass(/visible/);
  });
});
