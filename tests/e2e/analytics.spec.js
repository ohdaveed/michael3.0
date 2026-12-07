// tests/e2e/analytics.spec.js
import { test, expect } from "./fixtures.js";

const CTA_LOCATIONS = [
  {
    name: "nav",
    selector: '#nav .nav-actions [data-cta="book-consult"]',
    expectedLocation: "nav",
    scrollTarget: "#nav",
  },
];

test.describe("book_consult_click GA4 event", () => {
  test.beforeEach(async ({ page }) => {
    // The CTA opens Calendly in a new tab — block it so the popup never
    // actually reaches the real external site during the test.
    await page.context().route(/calendly\.com/, (route) => route.abort());
  });

  for (const {
    name,
    selector,
    expectedLocation,
    scrollTarget,
  } of CTA_LOCATIONS) {
    test(`fires with link_location "${expectedLocation}" from the ${name} CTA`, async ({
      page,
    }) => {
      // On the homepage the nav CTA scrolls to #book (see flow.spec.js); a page
      // without the calendar still opens Calendly in a new tab.
      await page.goto("/services.html");
      await page.locator(scrollTarget).evaluate((el) => el.scrollIntoView());

      const [popup] = await Promise.all([
        page.waitForEvent("popup"),
        page.locator(selector).click(),
      ]);
      await popup.close();

      await expect
        .poll(() =>
          page.evaluate(() =>
            (window.dataLayer || []).some((entry) => {
              const args = Array.from(entry);
              return args[0] === "event" && args[1] === "book_consult_click";
            }),
          ),
        )
        .toBe(true);

      const eventArgs = await page.evaluate(() =>
        (window.dataLayer || [])
          .map((entry) => Array.from(entry))
          .find(
            (args) => args[0] === "event" && args[1] === "book_consult_click",
          ),
      );
      expect(eventArgs[2].link_location).toBe(expectedLocation);
      expect(eventArgs[2].page_path).toBe("/services.html");
    });
  }

  test("the homepage nav CTA is counted without leaving the page", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/index.html");
    await page.locator(".nav-actions .nav-cta").click();
    await expect
      .poll(() =>
        page.evaluate(() =>
          (window.dataLayer || [])
            .map((entry) => Array.from(entry))
            .some(
              (args) =>
                args[1] === "book_consult_click" &&
                args[2].link_location === "nav",
            ),
        ),
      )
      .toBe(true);
  });
});

test.describe("book_consult_click from the hero", () => {
  test.beforeEach(async ({ page }) => {
    await page.context().route(/calendly\.com/, (route) => route.abort());
  });

  // The hero button scrolls to the on-page calendar (#book), so no popup.
  test('fires with link_location "hero" without leaving the page', async ({
    page,
  }) => {
    await page.goto("/index.html");
    await page.locator('.hero [data-cta="book-consult"]').click();

    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (window.dataLayer || [])
              .map((entry) => Array.from(entry))
              .find(
                (args) =>
                  args[0] === "event" && args[1] === "book_consult_click",
              )?.[2],
        ),
      )
      .toEqual({ link_location: "hero", page_path: "/index.html" });
  });
});

test.describe("book_consult_click from the sticky pill and the fallback", () => {
  test.beforeEach(async ({ page }) => {
    await page.context().route(/calendly\.com/, (route) => route.abort());
  });

  const bookClick = (page) =>
    page.evaluate(
      () =>
        (window.dataLayer || [])
          .map((entry) => Array.from(entry))
          .find(
            (args) => args[0] === "event" && args[1] === "book_consult_click",
          )?.[2],
    );

  test("sticky pill on a page without the calendar opens Calendly", async ({
    page,
  }) => {
    // The dock shows at 768px and below; the nav bar carries booking above.
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto("/services.html");
    // Past the funding checklist, which hides the pill while it is on
    // screen, and clear of any booking button; the page has no #book.
    await page.locator("#practices").evaluate((el) => el.scrollIntoView());
    await expect(page.locator("#stickyCta")).toHaveClass(/visible/);
    const [popup] = await Promise.all([
      page.waitForEvent("popup"),
      page.locator("#stickyCta").click(),
    ]);
    await popup.close();
    await expect
      .poll(() => bookClick(page))
      .toEqual({ link_location: "sticky", page_path: "/services.html" });
  });

  test("sticky pill on the homepage scrolls to the calendar", async ({
    page,
  }) => {
    // The dock shows at 768px and below; the nav bar carries booking above.
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto("/index.html");
    const sticky = page.locator("#stickyCta");
    await expect(sticky).toHaveAttribute("href", "#book");
    await expect(sticky).not.toHaveAttribute("target", /.*/);
    await page.locator("#about").evaluate((el) => el.scrollIntoView());
    await sticky.click();
    await expect
      .poll(() => bookClick(page))
      .toEqual({ link_location: "sticky", page_path: "/index.html" });
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.id))
      .toBe("book");
  });

  test("calendar fallback link is counted", async ({ page }) => {
    await page.goto("/index.html");
    await page.locator("#book").evaluate((el) => el.scrollIntoView());
    const [popup] = await Promise.all([
      page.waitForEvent("popup"),
      page.locator("#bookingFallback").click(),
    ]);
    await popup.close();
    await expect
      .poll(() => bookClick(page))
      .toEqual({ link_location: "book-fallback", page_path: "/index.html" });
  });
});

test.describe("send_message_click GA4 event", () => {
  test("fires with link_location from the hero secondary CTA", async ({
    page,
  }) => {
    await page.goto("/index.html");
    // Cancel the navigation so the dataLayer can be inspected on this page.
    await page.evaluate(() =>
      document.addEventListener("click", (e) => e.preventDefault()),
    );
    await page.locator('.hero a[href="contact.html#message"]').click();

    await expect
      .poll(() =>
        page.evaluate(() =>
          (window.dataLayer || []).some((entry) => {
            const args = Array.from(entry);
            return args[0] === "event" && args[1] === "send_message_click";
          }),
        ),
      )
      .toBe(true);
  });

  test("fires on service-prefilled message links (?service=...#message)", async ({
    page,
  }) => {
    await page.goto("/services.html");
    await page.evaluate(() =>
      document.addEventListener("click", (e) => e.preventDefault()),
    );
    await page
      .locator('a[href="contact.html?service=TRUST_PACKAGE#message"]')
      .first()
      .click();

    await expect
      .poll(() =>
        page.evaluate(() =>
          (window.dataLayer || []).some((entry) => {
            const args = Array.from(entry);
            return args[0] === "event" && args[1] === "send_message_click";
          }),
        ),
      )
      .toBe(true);
  });
});

test.describe("book_consult_scheduled GA4 event", () => {
  const scheduledEvents = (page) =>
    page.evaluate(() =>
      (window.dataLayer || [])
        .map((entry) => Array.from(entry))
        .filter(
          (args) => args[0] === "event" && args[1] === "book_consult_scheduled",
        )
        .map((args) => args[2]),
    );

  const sendMessage = (page, origin, data) =>
    page.evaluate(
      ([o, d]) =>
        window.dispatchEvent(
          new MessageEvent("message", { origin: o, data: d }),
        ),
      [origin, data],
    );

  test.beforeEach(async ({ page }) => {
    await page.context().route(/calendly\.com/, (route) => route.abort());
    await page.goto("/index.html");
  });

  test("fires once for a Calendly booking, without the payload", async ({
    page,
  }) => {
    await sendMessage(page, "https://calendly.com", {
      event: "calendly.event_scheduled",
      payload: { invitee: { uri: "https://api.calendly.com/x" } },
    });
    await expect.poll(() => scheduledEvents(page)).toHaveLength(1);
    const [params] = await scheduledEvents(page);
    expect(Object.keys(params).sort()).toEqual(["link_location", "page_path"]);
    expect(params).toEqual({
      link_location: "home-inline",
      page_path: "/index.html",
    });
  });

  test("ignores other origins", async ({ page }) => {
    await sendMessage(page, "https://evil.example", {
      event: "calendly.event_scheduled",
    });
    // A real booking afterwards proves the listener was live for the first.
    await sendMessage(page, "https://calendly.com", {
      event: "calendly.event_scheduled",
    });
    await expect.poll(() => scheduledEvents(page)).toHaveLength(1);
  });

  test("ignores other Calendly events", async ({ page }) => {
    await sendMessage(page, "https://calendly.com", {
      event: "calendly.page_height",
    });
    // A real booking afterwards proves the listener was live for the first.
    await sendMessage(page, "https://calendly.com", {
      event: "calendly.event_scheduled",
    });
    await expect.poll(() => scheduledEvents(page)).toHaveLength(1);
  });
});

// Quiz funnel: did anyone start the estate check, and did they finish it?
// Counts only — never which answers a visitor gave.
test.describe("estate quiz GA4 events", () => {
  function eventsNamed(page, name) {
    return page.evaluate(
      (eventName) =>
        (window.dataLayer || [])
          .map((entry) => Array.from(entry))
          .filter((args) => args[0] === "event" && args[1] === eventName)
          .map((args) => args[2]),
      name,
    );
  }

  async function answerAll(page, answer) {
    const result = page.locator("#quizResultView");
    while (await result.isHidden()) {
      await page
        .locator(`#quizQuestionArea .quiz-option-btn[data-answer="${answer}"]`)
        .click();
    }
  }

  test("quiz_start fires once per start, with the page only", async ({
    page,
  }) => {
    await page.goto("/estate-planning.html");
    await page.locator("#quizStartBtn").click();
    await expect.poll(() => eventsNamed(page, "quiz_start")).toHaveLength(1);
    const [params] = await eventsNamed(page, "quiz_start");
    expect(params).toEqual({ page_path: "/estate-planning.html" });
  });

  test("quiz_complete sends the gap count and nothing about the answers", async ({
    page,
  }) => {
    await page.goto("/estate-planning.html");
    await page.locator("#quizStartBtn").click();
    // "No" to the first question skips the plan-review follow-ups.
    await answerAll(page, "no");
    const gapItems = await page.locator(".quiz-gap-list li").count();
    expect(gapItems).toBeGreaterThan(0);

    await expect.poll(() => eventsNamed(page, "quiz_complete")).toHaveLength(1);
    const [params] = await eventsNamed(page, "quiz_complete");
    expect(Object.keys(params).sort()).toEqual([
      "gap_count",
      "page_path",
      "question_count",
    ]);
    expect(params.gap_count).toBe(gapItems);
    expect(params.question_count).toBeGreaterThanOrEqual(gapItems);
    expect(params.page_path).toBe("/estate-planning.html");
  });

  test("an all-yes run reports zero gaps", async ({ page }) => {
    await page.goto("/estate-planning.html");
    await page.locator("#quizStartBtn").click();
    await answerAll(page, "yes");
    await expect.poll(() => eventsNamed(page, "quiz_complete")).toHaveLength(1);
    const [params] = await eventsNamed(page, "quiz_complete");
    expect(params.gap_count).toBe(0);
  });

  test("booking from the quiz result is attributed to the quiz", async ({
    page,
  }) => {
    await page.context().route(/calendly\.com/, (route) => route.abort());
    await page.goto("/estate-planning.html");
    await page.locator("#quizStartBtn").click();
    await answerAll(page, "no");
    const [popup] = await Promise.all([
      page.waitForEvent("popup"),
      page.locator('#quizResultView [data-cta="book-consult"]').click(),
    ]);
    await popup.close();
    await expect
      .poll(async () =>
        (await eventsNamed(page, "book_consult_click")).map(
          (p) => p.link_location,
        ),
      )
      .toEqual(["quiz"]);
  });
});
