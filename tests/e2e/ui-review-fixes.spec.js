import { test, expect } from "./fixtures.js";

// Fixes from the 2027-01-01 design review.
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

for (const path of ["/services.html", "/results.html"]) {
  test(`${path} sub-nav highlights the section on screen`, async ({ page }) => {
    await page.goto(path);
    const current = page.locator('.section-subnav a[aria-current="true"]');
    // The menu needn't follow page order: Services lists Probate second.
    const lastInPage = await page
      .locator(".section-subnav a")
      .evaluateAll((els) => {
        const top = (el) =>
          document
            .querySelector(el.getAttribute("href"))
            .getBoundingClientRect().top;
        return els.sort((a, b) => top(a) - top(b)).pop().textContent;
      });

    // Instant jumps, as the Home and End keys make: nothing in between is
    // ever on screen.
    const jump = (y) =>
      page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);
    await jump(1e6);
    await expect(current).toHaveText(lastInPage);
    await jump(0);
    await expect(current).toHaveCount(0);
  });
}

test("the trust package price is styled like the other starting-point prices", async ({
  page,
}) => {
  await page.goto("/index.html");
  const styles = await page.locator("#needs .needs-price").evaluateAll((els) =>
    els.map((el) => {
      const { fontSize, color, fontWeight } = getComputedStyle(
        el.querySelector("li") ?? el,
      );
      return { fontSize, color, fontWeight };
    }),
  );
  expect(styles).toHaveLength(3);
  expect(styles[0]).toEqual(styles[1]);
  expect(styles[0]).toEqual(styles[2]);
});

for (const path of ["/about.html", "/living-trusts.html", "/probate.html"]) {
  test(`${path} keeps the disclaimer clear of the request button`, async ({
    page,
  }) => {
    await page.goto(path);
    const gap = await page.locator(".cta-banner").evaluate((banner) => {
      const box = (s) => banner.querySelector(s).getBoundingClientRect();
      return box(".no-relationship-note").top - box(".btn-primary").bottom;
    });
    expect(gap).toBeGreaterThanOrEqual(20);
  });
}

test("the footer shows the current year", async ({ page }) => {
  await page.goto("/index.html");
  await expect(page.locator(".footer-copy")).toContainText(
    `© ${new Date().getFullYear()} Michael Lehr`,
  );
});
