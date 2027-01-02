import { test, expect } from "./fixtures.js";

// services.html: coded message links land on the form, "Request a review"
// carries its own topic, the funding checklist keeps the floating pill off
// its rows, and its progress note sits next to the progress bar.
test.beforeEach(async ({ page }) => {
  await page.context().route(/form\.jotform\.com/, (route) => route.abort());
});

test.describe("Services page", () => {
  test("every message link that names a service lands on the form", async ({
    page,
  }) => {
    await page.goto("/services.html");
    const hrefs = await page
      .locator('main a[href*="contact.html?service="]')
      .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
    // Five since the elder law fee row was removed (2026-12-04); the parent
    // callout replaced the elder law section's link with TRUST_PACKAGE.
    expect(hrefs.length).toBeGreaterThanOrEqual(5);
    for (const href of hrefs) {
      expect(href).toMatch(/^contact\.html\?service=[A-Z_]+#message$/);
    }
  });

  test('"Request a review" pre-selects the trust amendment topic', async ({
    page,
  }) => {
    await page.goto("/services.html");
    await expect(
      page.getByRole("link", { name: /Request a review/ }),
    ).toHaveAttribute("href", "contact.html?service=TRUST_AMENDMENT#message");
  });

  test("the floating request pill stays off the checklist rows", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/services.html");
    // Past the fold so the pill would normally be showing.
    await page.evaluate(() => window.scrollTo(0, window.innerHeight * 1.2));
    await page.locator("#fundingChecklistList").scrollIntoViewIfNeeded();
    await page
      .locator('[data-funding-id="beneficiary"]')
      .scrollIntoViewIfNeeded();
    await expect(page.locator("#stickyCta")).not.toHaveClass(/visible/);
  });

  test("the progress note sits with the progress bar, not in the intro", async ({
    page,
  }) => {
    await page.goto("/services.html");
    await expect(
      page.locator(".funding-checklist-widget .funding-progress-note"),
    ).toContainText("saved on this device");
    await expect(page.locator(".funding-checklist-intro")).not.toContainText(
      "saved on this device",
    );
  });

  test("the service chooser surfaces direct links to all four practice guides", async ({
    page,
    request,
  }) => {
    await page.goto("/services.html");
    const chooser = page.locator("#which-service");
    const guideHrefs = [
      "living-trusts.html",
      "estate-planning.html",
      "probate.html",
      "trust-administration.html",
    ];

    for (const href of guideHrefs) {
      const link = chooser.locator(`a.service-fee-guide-link[href="${href}"]`);
      await expect(link).toBeVisible();
      expect((await request.get(`/${href}`)).status(), href).toBe(200);
    }

    await page.setViewportSize({ width: 375, height: 812 });
    const guideOverflow = await chooser
      .locator(".service-fee-guide")
      .evaluate((el) => el.scrollWidth > el.clientWidth);
    expect(guideOverflow).toBe(false);

    const heights = await chooser
      .locator(".service-fee-guide-link, .service-fee-link")
      .evaluateAll((els) =>
        els.map((el) => Math.round(el.getBoundingClientRect().height)),
      );
    for (const h of heights) {
      expect(h).toBeGreaterThanOrEqual(44);
    }
  });
});

test("general inquiries leave the service open", async ({ page }) => {
  await page.goto("/estate-planning.html");
  await expect(
    page.locator('main a[data-cta="request-consult"]'),
  ).toHaveAttribute("href", "contact.html#message");
  for (const path of ["/", "/preview-index.html"]) {
    await page.goto(path);
    await expect(
      page
        .locator(".doc-card")
        .filter({ hasText: "Someone Has Died" })
        .locator('[data-cta="request-consult"]'),
    ).toHaveAttribute("href", "contact.html#message");
  }
});

test.describe("Specific practice guide CTAs prefill the service", () => {
  const GUIDES = {
    "/probate.html": "PROBATE_ADMINISTRATION",
    "/trust-administration.html": "TRUST_ADMINISTRATION",
    "/living-trusts.html": "TRUST_PACKAGE",
  };
  for (const [path, code] of Object.entries(GUIDES)) {
    test(`${path} asks for ${code}`, async ({ page }) => {
      await page.goto(path);
      await expect(
        page.locator(`main a[href="contact.html?service=${code}#message"]`),
      ).toHaveCount(1);
      await expect(
        page.locator('main a[href="contact.html#message"]'),
      ).toHaveCount(0);
    });
  }
});
