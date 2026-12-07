import { test, expect } from "./fixtures.js";

// Flow fixes from audit #102. Calendly and Jotform are never reached for real.
test.beforeEach(async ({ page }) => {
  await page
    .context()
    .route(/calendly\.com|form\.jotform\.com/, (route) => route.abort());
});

test.describe("Nav booking links", () => {
  test("on the homepage, the desktop nav CTA scrolls to the calendar", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/index.html");
    const cta = page.locator(".nav-actions .nav-cta");
    await expect(cta).toHaveAttribute("href", "#book");
    await expect(cta).not.toHaveAttribute("target", /.*/);
    await expect(cta).not.toContainText("new tab");
    // WCAG 2.5.3 Label in Name: visible text stays in the accessible name.
    await expect(cta).not.toHaveAttribute("aria-label", /.*/);
    await expect(cta).toHaveAccessibleName(/Complimentary Consultation/i);

    let popup = false;
    page.on("popup", () => (popup = true));
    await cta.click();
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.id))
      .toBe("book");
    expect(popup).toBe(false);
  });

  test("on the homepage, the drawer CTA closes the menu and reaches #book", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/index.html");
    await page.locator(".mobile-toggle").click();
    const cta = page.locator(".nav-drawer-cta");
    await expect(cta).toHaveAttribute("href", "#book");
    await cta.click();
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.id))
      .toBe("book");
    await expect(page.locator(".mobile-toggle")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  test("on a page without the calendar, nav CTAs still open Calendly in a new tab", async ({
    page,
  }) => {
    await page.goto("/services.html");
    for (const sel of [".nav-actions .nav-cta", ".nav-drawer-cta"]) {
      const cta = page.locator(sel);
      await expect(cta).toHaveAttribute("href", /^https:\/\/calendly\.com\//);
      await expect(cta).toHaveAttribute("target", "_blank");
    }
  });
});

test.describe("Send a message", () => {
  test("every message link targets the form; Contact nav links target the page", async ({
    page,
  }) => {
    for (const path of [
      "/index.html",
      "/services.html",
      "/faq.html",
      "/process.html",
      "/results.html",
      "/what-to-expect.html",
      "/estate-planning.html",
      "/living-trusts.html",
      "/probate.html",
      "/trust-administration.html",
      "/bay-area-virtual.html",
    ]) {
      await page.goto(path);
      await expect(
        page.locator('main a[href*="contact.html"][href$="#contact"]'),
        `${path} has message links to #contact`,
      ).toHaveCount(0);
      await expect(
        page.locator('nav a[href="contact.html#contact"]'),
      ).toHaveCount(1);
    }
  });

  test("on a phone, the hero message link lands with the form on screen", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/index.html");
    await Promise.all([
      page.waitForURL(/contact\.html#message$/),
      page.locator('.hero a[href="contact.html#message"]').click(),
    ]);
    const top = await page.evaluate(
      () => document.querySelector("#message").getBoundingClientRect().top,
    );
    // Below the fixed nav, not hidden under it.
    const navBottom = await page.evaluate(
      () => document.querySelector("#nav").getBoundingClientRect().bottom,
    );
    expect(top).toBeGreaterThanOrEqual(navBottom);
    expect(top).toBeLessThan(844 / 2);
  });
});

test.describe("Booking calendar fallback", () => {
  test("a blocked calendar shows a message, not a blank box; Calendly's first message removes it", async ({
    page,
  }) => {
    await page.goto("/index.html");
    const note = page.locator(".booking-placeholder");
    await note.scrollIntoViewIfNeeded();
    await expect(note).toBeVisible();
    await expect(note).toContainText("(415) 800-1795");
    await expect(note).toHaveAttribute("aria-hidden", "true");

    await page.evaluate(() =>
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://calendly.com",
          data: { event: "calendly.page_height", payload: { height: "900" } },
        }),
      ),
    );
    await expect(note).toBeHidden();
  });

  test("a message from any other origin does not remove it", async ({
    page,
  }) => {
    await page.goto("/index.html");
    await page.evaluate(() =>
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://example.com",
          data: { event: "calendly.page_height", payload: { height: "900" } },
        }),
      ),
    );
    await expect(page.locator(".booking-placeholder")).toBeAttached();
    await expect(page.locator(".booking-card")).not.toHaveAttribute(
      "data-ready",
      /.*/,
    );
  });
});
