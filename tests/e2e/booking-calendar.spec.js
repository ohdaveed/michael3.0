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
      /calendly\.com\/lehrlaw\/estate-planning-consultation\?embed_domain=www\.lehr-law\.com&embed_type=Inline&hide_event_type_details=1$/,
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
    await expect(message).toHaveAttribute("href", "contact.html#message");
  });

  test("in-page booking links point at #book", async ({ page }) => {
    const links = page.locator(
      'main [data-cta="book-consult"]:not(#bookingFallback)',
    );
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

test.describe("Booking frame height", () => {
  const sendHeight = (page, origin, height) =>
    page.evaluate(
      ([o, h]) =>
        window.dispatchEvent(
          new MessageEvent("message", {
            origin: o,
            data: { event: "calendly.page_height", payload: { height: h } },
          }),
        ),
      [origin, height],
    );
  const frameHeight = (page) =>
    page
      .locator("#bookingFrame")
      .evaluate((el) => el.getBoundingClientRect().height);

  test.beforeEach(async ({ page }) => {
    await page.context().route(/calendly\.com/, (route) => route.abort());
    await page.goto("/index.html");
  });

  test("grows to the height Calendly reports", async ({ page }) => {
    await sendHeight(page, "https://calendly.com", "1240px");
    await expect.poll(() => frameHeight(page)).toBe(1240);
  });

  test("ignores heights from other origins and absurd values", async ({
    page,
  }) => {
    const before = await frameHeight(page);
    await sendHeight(page, "https://evil.example", "5000px");
    await sendHeight(page, "https://calendly.com", "2px");
    await sendHeight(page, "https://calendly.com", "99999px");
    // A valid message afterwards proves the listener was live.
    await sendHeight(page, "https://calendly.com", `${before + 10}px`);
    await expect.poll(() => frameHeight(page)).toBe(before + 10);
  });
});

test.describe("Booking fallback when Calendly is blocked", () => {
  test("the new-tab link is on screen with the section heading at 390px", async ({
    page,
  }) => {
    await page.context().route(/calendly\.com/, (route) => route.abort());
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/index.html");
    // Instant: the page scrolls smoothly, and a mid-scroll box is meaningless.
    await page
      .locator("#book")
      .evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
    const box = await page.locator("#bookingFallback").boundingBox();
    expect(box).not.toBeNull();
    expect(box.y + box.height).toBeLessThanOrEqual(844);
  });
});

test("booking buttons keep a space before the arrow", async ({ page }) => {
  await page.goto("/index.html");
  for (const link of await page
    .locator('main [data-cta="book-consult"]:not(#bookingFallback)')
    .all()) {
    await expect(link).toHaveText(/\S →$/);
  }
});
