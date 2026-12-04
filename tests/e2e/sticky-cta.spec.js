import { test, expect } from "./fixtures.js";

// Scroll a section to the top of the viewport and let the observers settle.
const scrollToSection = (page, selector) =>
  page.locator(selector).evaluate((el) => el.scrollIntoView());

test.describe("Sticky consultation CTA", () => {
  test("stays hidden on load and appears after scrolling past the fold", async ({
    page,
  }) => {
    await page.goto("/index.html");

    const stickyCta = page.locator("#stickyCta");
    await expect(stickyCta).not.toHaveClass(/visible/);

    // #about is past 80% of the viewport and holds no booking button.
    await scrollToSection(page, "#about");
    await expect(stickyCta).toHaveClass(/visible/);

    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(stickyCta).not.toHaveClass(/visible/);
  });

  test("is out of the tab order and unclickable while hidden", async ({
    page,
  }) => {
    await page.goto("/index.html");

    const stickyCta = page.locator("#stickyCta");
    await expect(stickyCta).not.toHaveClass(/visible/);
    await expect(stickyCta).toBeHidden();

    // Tab through the first stops: the hidden pill must never take focus.
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      await expect(stickyCta).not.toBeFocused();
    }
  });

  test("hides while an in-page booking button is on screen", async ({
    page,
  }) => {
    await page.goto("/index.html");
    const stickyCta = page.locator("#stickyCta");

    await scrollToSection(page, "#about");
    await expect(stickyCta).toHaveClass(/visible/);

    // The on-page calendar (#book) is itself the booking surface.
    await scrollToSection(page, "#book");
    await expect(stickyCta).not.toHaveClass(/visible/);
  });

  test("does not cover the quiz result's actions", async ({ page }) => {
    await page.goto("/index.html");
    const stickyCta = page.locator("#stickyCta");

    await page.locator("#quizStartBtn").click();
    const resultView = page.locator("#quizResultView");
    // The quiz has five questions and advances on each answer.
    for (let i = 0; i < 5; i++) {
      await page.locator("#quizQuestionArea button").first().click();
    }
    await expect(resultView).toBeVisible();
    await resultView.evaluate((el) => el.scrollIntoView({ block: "center" }));

    await expect(stickyCta).not.toHaveClass(/visible/);
  });

  test("hides at the page end so it doesn't cover the footer's legal links", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/faq.html");
    const stickyCta = page.locator("#stickyCta");

    await scrollToSection(page, ".faq-grid");
    await expect(stickyCta).toHaveClass(/visible/);

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(stickyCta).not.toHaveClass(/visible/);
  });

  for (const path of [
    "/contact.html",
    "/thank-you.html",
    "/booking-confirmed.html",
  ]) {
    test(`is not rendered on ${path}, where booking is the page's main content`, async ({
      page,
    }) => {
      await page.goto(path);
      await expect(page.locator("#stickyCta")).toHaveCount(0);
    });
  }
});
