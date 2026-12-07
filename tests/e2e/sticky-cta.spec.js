import { test, expect } from "./fixtures.js";

// Each helper scrolls instantly (not the site's smooth scroll, so chained
// relative scrolls start where the last one landed) and then waits two
// frames for the page's scroll handlers. Without the wait, back-to-back
// scrolls land in one frame and fire a single scroll event, hiding the
// direction the phone tests depend on.

// Scroll a section to the top of the viewport and let the observers settle.
const scrollToSection = (page, selector) =>
  page.locator(selector).evaluate(async (el) => {
    el.scrollIntoView({ behavior: "instant" });
    await new Promise((r) =>
      requestAnimationFrame(() => requestAnimationFrame(r)),
    );
  });

// Scroll by a relative amount, so the dock sees a direction.
const scrollByY = (page, dy) =>
  page.evaluate(async (d) => {
    window.scrollBy({ top: d, behavior: "instant" });
    await new Promise((r) =>
      requestAnimationFrame(() => requestAnimationFrame(r)),
    );
  }, dy);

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
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/estate-planning.html");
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
    // A scroll down hides the dock on phones; scroll up a little to reveal
    // it. (.faq-grid sits just past the fold, hence down before up.)
    await scrollByY(page, 200);
    await scrollByY(page, -50);
    await expect(stickyCta).toHaveClass(/visible/);

    await scrollToSection(page, ".footer-bottom");
    // Scrolling down alone hides the dock on phones, so scroll back up a
    // little with the footer's legal links still on screen: only the
    // footer rule can keep it hidden here.
    await scrollByY(page, -20);
    await expect(page.locator(".footer-bottom")).toBeInViewport();
    await expect(stickyCta).not.toHaveClass(/visible/);
  });

  test("does not hide on scroll down at tablet width", async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto("/index.html");
    const stickyCta = page.locator("#stickyCta");

    await scrollToSection(page, "#about");
    await scrollByY(page, 200);
    await expect(stickyCta).toBeVisible();
  });

  // Above 768px the fixed nav bar keeps the booking button on screen, so a
  // second floating one only added to the pile of calls to action.
  test("is not shown above 768px, where the nav bar carries the booking button", async ({
    page,
  }) => {
    for (const width of [769, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/index.html");
      await scrollToSection(page, "#about");
      await expect(page.locator("#nav .nav-cta")).toBeVisible();
      await expect(page.locator(".sticky-dock"), `${width}px`).toBeHidden();
    }
  });

  // On a phone the dock sat over body copy mid-scroll, so it gets out of
  // the way while the visitor scrolls down and returns on scroll up.
  test.describe("on a phone", () => {
    // Settle on a spot where the dock shows, so a later "hidden" assertion
    // can't pass merely because the scroll handler hasn't run yet.
    const revealDock = async (page) => {
      await scrollToSection(page, "#about");
      await scrollByY(page, -50);
      await expect(page.locator("#stickyCta")).toHaveClass(/visible/);
    };

    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto("/index.html");
    });

    test("hides while scrolling down and returns on scroll up", async ({
      page,
    }) => {
      const stickyCta = page.locator("#stickyCta");
      const stickyMessage = page.locator("#stickyMessage");

      await scrollToSection(page, "#about");
      await scrollByY(page, -50);
      await expect(stickyCta).toHaveClass(/visible/);

      await scrollByY(page, 200);
      await expect(stickyCta).not.toHaveClass(/visible/);
      await expect(stickyMessage).not.toHaveClass(/visible/);

      await scrollByY(page, -50);
      await expect(stickyCta).toHaveClass(/visible/);
      await expect(stickyMessage).toHaveClass(/visible/);
    });

    test("ignores upward jitter under the tolerance", async ({ page }) => {
      const stickyCta = page.locator("#stickyCta");

      await revealDock(page);
      await scrollByY(page, 200);
      await expect(stickyCta).not.toHaveClass(/visible/);

      // scrollByY waits for the scroll handlers, so no further wait is needed.
      await scrollByY(page, -4);
      await expect(stickyCta).not.toHaveClass(/visible/);
    });

    test("stays hidden when scrolling up past the fold", async ({ page }) => {
      const stickyCta = page.locator("#stickyCta");

      // services.html has no booking button near its top (the homepage hero
      // does, which would hide the dock by itself). Start from a showing
      // dock, then keep scrolling up into the fold: only the fold rule can
      // hide it there.
      await page.goto("/services.html");
      await scrollToSection(page, "#practices");
      await scrollByY(page, -50);
      await expect(stickyCta).toHaveClass(/visible/);
      await scrollByY(page, 100 - (await page.evaluate(() => window.scrollY)));
      await expect(stickyCta).not.toHaveClass(/visible/);
    });

    test("stays hidden scrolling up while the calendar is on screen", async ({
      page,
    }) => {
      const stickyCta = page.locator("#stickyCta");

      await scrollToSection(page, "#book");
      await scrollByY(page, -50);
      await expect(stickyCta).not.toHaveClass(/visible/);
    });

    test("narrowing to a phone after scrolling down on desktop keeps it shown", async ({
      page,
    }) => {
      const stickyCta = page.locator("#stickyCta");

      await page.setViewportSize({ width: 768, height: 812 });
      await scrollToSection(page, "#about");
      await scrollByY(page, 200);
      await expect(stickyCta).toHaveClass(/visible/);

      // A desktop scroll down is not a phone scroll down.
      await page.setViewportSize({ width: 375, height: 812 });
      await expect(page.locator("#about")).toBeInViewport();
      await expect(stickyCta).toHaveClass(/visible/);

      // ...but a phone scroll down after that still hides it.
      await scrollByY(page, 200);
      await expect(stickyCta).not.toHaveClass(/visible/);
    });

    test("stays shown while one of its own links has keyboard focus", async ({
      page,
    }) => {
      const stickyCta = page.locator("#stickyCta");

      await revealDock(page);
      await stickyCta.focus();
      await scrollByY(page, 200);
      await expect(stickyCta).toHaveClass(/visible/);
      await expect(stickyCta).toBeFocused();

      // Focus leaving the dock lets the scroll-down rule apply again.
      await stickyCta.blur();
      await expect(stickyCta).not.toHaveClass(/visible/);
    });

    test("reappears when the viewport widens to a tablet", async ({ page }) => {
      const stickyCta = page.locator("#stickyCta");

      await revealDock(page);
      await scrollByY(page, 200);
      await expect(stickyCta).not.toHaveClass(/visible/);

      await page.setViewportSize({ width: 768, height: 812 });
      await expect(stickyCta).toHaveClass(/visible/);
    });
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
