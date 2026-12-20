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

    // #about is past 80% of the viewport and holds no request button.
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

  test("hides while an in-page request button is on screen", async ({
    page,
  }) => {
    await page.goto("/index.html");
    const stickyCta = page.locator("#stickyCta");

    await scrollToSection(page, "#about");
    await expect(stickyCta).toHaveClass(/visible/);

    // The pricing card's own "Request a complimentary consultation" button.
    await scrollToSection(page, '#pricing [data-cta="request-consult"]');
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

  test("does not hide on scroll down at desktop width", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/index.html");
    const stickyCta = page.locator("#stickyCta");

    await scrollToSection(page, "#about");
    await scrollByY(page, 200);
    await expect(stickyCta).toHaveClass(/visible/);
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

      await scrollToSection(page, "#about");
      await scrollByY(page, -50);
      await expect(stickyCta).toHaveClass(/visible/);

      await scrollByY(page, 200);
      await expect(stickyCta).not.toHaveClass(/visible/);

      await scrollByY(page, -50);
      await expect(stickyCta).toHaveClass(/visible/);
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

    test("ignores scroll anchoring when content above the viewport changes height", async ({
      page,
    }) => {
      const stickyCta = page.locator("#stickyCta");
      // Grows or shrinks a block at the top of main, as a late image or a
      // closing accordion above the reader would, and moves the page by the
      // same amount in the same task, which is what scroll anchoring does.
      // Chromium's own anchoring is switched off because whether it engages
      // depends on which element it picks as the anchor, which made the test
      // flaky; doing it by hand keeps the test about the hook. Returns how far
      // the page moved, so the test can't pass if nothing moved.
      const resizeAbove = (height) =>
        page.evaluate(async (h) => {
          document.documentElement.style.overflowAnchor = "none";
          let block = document.getElementById("anchor-test-block");
          if (!block) {
            block = document.createElement("div");
            block.id = "anchor-test-block";
            block.style.height = "0px";
            document.querySelector("main").prepend(block);
          }
          const before = window.scrollY;
          const delta = h - block.offsetHeight;
          block.style.height = `${h}px`;
          window.scrollBy({ top: delta, behavior: "instant" });
          await new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r)),
          );
          return Math.round(window.scrollY - before);
        }, height);

      await revealDock(page);
      expect(await resizeAbove(300)).toBe(300);
      await expect(stickyCta).toHaveClass(/visible/);

      await scrollByY(page, 200);
      await expect(stickyCta).not.toHaveClass(/visible/);
      expect(await resizeAbove(100)).toBe(-200);
      await expect(stickyCta).not.toHaveClass(/visible/);
    });

    test("still hides on a real scroll down after content below the viewport grows", async ({
      page,
    }) => {
      const stickyCta = page.locator("#stickyCta");

      await revealDock(page);
      // Content growing below the reader doesn't move the page, and the
      // next scroll down of the same size must not be mistaken for anchoring.
      const moved = await page.evaluate(async () => {
        const before = window.scrollY;
        const block = document.createElement("div");
        block.style.height = "200px";
        document.querySelector("main").append(block);
        await new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        );
        return Math.round(window.scrollY - before);
      });
      expect(moved).toBe(0);

      await scrollByY(page, 200);
      await expect(stickyCta).not.toHaveClass(/visible/);
    });

    test("stays hidden when scrolling up past the fold", async ({ page }) => {
      const stickyCta = page.locator("#stickyCta");

      // services.html has no request button near its top (the homepage hero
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

    test("stays hidden scrolling up while an in-page request button is on screen", async ({
      page,
    }) => {
      const stickyCta = page.locator("#stickyCta");

      await scrollToSection(page, '#pricing [data-cta="request-consult"]');
      await scrollByY(page, -50);
      await expect(stickyCta).not.toHaveClass(/visible/);
    });

    // Crossing the breakpoint at 768 -> 767 rather than 1024 -> 375. Every CSS
    // media query sits at 768px, so both widths get the same stacked layout and
    // the page does not reflow; only js/sticky-cta.js changes behaviour, since
    // its matchMedia is "(max-width: 767px)". A wider jump re-lays out the page
    // under the preserved scroll position, landing the viewport on whichever
    // section happens to be there -- so the test would be asserting where the
    // sections fall, not that the direction state resets.
    test("narrowing to a phone after scrolling down on desktop keeps it shown", async ({
      page,
    }) => {
      const stickyCta = page.locator("#stickyCta");
      const docHeight = () =>
        page.evaluate(() => document.documentElement.scrollHeight);
      // The pill also hides whenever an in-page request button is on screen,
      // which would mask the behaviour under test.
      const ctasOnScreen = () =>
        page.evaluate(
          () =>
            [
              ...document.querySelectorAll(
                'main [data-cta="request-consult"], [data-hides-sticky-cta]',
              ),
            ].filter((el) => {
              const box = el.getBoundingClientRect();
              return box.bottom > 0 && box.top < window.innerHeight;
            }).length,
        );

      await page.setViewportSize({ width: 768, height: 812 });
      await scrollToSection(page, "#about");
      await scrollByY(page, 200);
      const heightBefore = await docHeight();
      expect(await ctasOnScreen()).toBe(0);
      await expect(stickyCta).toHaveClass(/visible/);

      // A desktop scroll down is not a phone scroll down.
      // setViewportSize resolves before the page hears the breakpoint's
      // change event. Scroll before it lands and the module's direction
      // reset fires in the same frame as the scroll, takes the scrolled-to
      // position as its baseline, and the scroll down below never registers.
      await page.evaluate(() => {
        window.__phoneBreakpoint = new Promise((resolve) =>
          window
            .matchMedia("(max-width: 767px)")
            .addEventListener("change", resolve, { once: true }),
        );
      });
      await page.setViewportSize({ width: 767, height: 812 });
      await page.evaluate(() => window.__phoneBreakpoint);
      // One pixel narrower rewraps some text, which moves the page height by a
      // few pixels and varies between runs. The reflow this guard is here to
      // catch is a jump to a different layout: 768px -> 375px grows the page by
      // about 2,000px, so a 100px bound has room to spare either way.
      expect(Math.abs((await docHeight()) - heightBefore)).toBeLessThan(100);
      expect(await ctasOnScreen()).toBe(0);
      await expect(stickyCta).toHaveClass(/visible/);

      // ...but a phone scroll down after that still hides it.
      await scrollByY(page, 200);
      await expect(stickyCta).not.toHaveClass(/visible/);

      // And a scroll up brings it back.
      await scrollByY(page, -120);
      await expect(stickyCta).toHaveClass(/visible/);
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

    test("reappears when the viewport widens to desktop", async ({ page }) => {
      const stickyCta = page.locator("#stickyCta");

      await revealDock(page);
      await scrollByY(page, 200);
      await expect(stickyCta).not.toHaveClass(/visible/);

      await page.setViewportSize({ width: 1024, height: 812 });
      await expect(stickyCta).toHaveClass(/visible/);
    });
  });

  for (const path of [
    "/contact.html",
    "/thank-you.html",
    "/booking-confirmed.html",
  ]) {
    test(`is not rendered on ${path}, where the request or booking is already the page's main content`, async ({
      page,
    }) => {
      await page.goto(path);
      await expect(page.locator("#stickyCta")).toHaveCount(0);
    });
  }
});
