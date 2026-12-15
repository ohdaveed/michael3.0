import { test, expect } from "./fixtures.js";

// Flow fixes from audit #102. Jotform is never reached for real.
test.beforeEach(async ({ page }) => {
  await page.context().route(/form\.jotform\.com/, (route) => route.abort());
});

test.describe("Nav consultation links", () => {
  for (const path of ["/index.html", "/services.html"]) {
    test(`on ${path}, both nav CTAs request a consultation in the same tab`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(path);
      // The bar's button keeps the short label: the full one pushes it past
      // the viewport between 1241px and 1280px. The drawer is full width, so
      // it carries the label every in-page CTA uses.
      const LABELS = {
        ".nav-actions .nav-cta": "Request a consultation",
        ".nav-drawer-cta": "Request a complimentary consultation",
      };
      for (const [sel, label] of Object.entries(LABELS)) {
        const cta = page.locator(sel);
        await expect(cta).toHaveAttribute("href", "contact.html#message");
        await expect(cta).toHaveAttribute("data-cta", "request-consult");
        await expect(cta).not.toHaveAttribute("target", /.*/);
        // WCAG 2.5.3 Label in Name: visible text is the accessible name.
        await expect(cta).not.toHaveAttribute("aria-label", /.*/);
        await expect(cta).toHaveText(label);
      }
      // The drawer copy is display:none at this width, so only the bar's
      // link has a computed name.
      await expect(page.locator(".nav-actions .nav-cta")).toHaveAccessibleName(
        "Request a consultation",
      );
    });
  }

  test("on a phone, the drawer CTA opens the request form", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/index.html");
    await page.locator(".mobile-toggle").click();
    await Promise.all([
      page.waitForURL(/contact\.html#message$/),
      page.locator(".nav-drawer-cta").click(),
    ]);
    await expect(page.locator("#message")).toBeAttached();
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

// Audit #242: after a request or a booking, the nav and footer don't invite
// a second request. Every other page keeps them.
test.describe("Post-request pages drop the consultation CTAs", () => {
  const ctas = (page) =>
    page.locator(
      '#nav [data-cta="request-consult"], footer [data-cta="request-consult"]',
    );

  for (const path of ["/thank-you.html", "/booking-confirmed.html"]) {
    test(`${path} on desktop`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(path);
      await expect(ctas(page)).toHaveCount(3);
      for (const cta of await ctas(page).all()) await expect(cta).toBeHidden();
    });

    test(`${path} in the phone drawer`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(path);
      await page.locator(".mobile-toggle").click();
      await expect(page.locator(".nav-drawer-tel")).toBeVisible();
      await expect(page.locator(".nav-drawer-cta")).toBeHidden();
    });
  }

  test("the homepage keeps them", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/index.html");
    await expect(page.locator("#nav .nav-cta")).toBeVisible();
    await expect(
      page.locator('footer [data-cta="request-consult"]'),
    ).toBeVisible();
  });
});
