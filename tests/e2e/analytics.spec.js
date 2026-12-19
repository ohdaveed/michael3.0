// tests/e2e/analytics.spec.js
import { test, expect, gotoAsLiveSite } from "./fixtures.js";

// Consultation-request links navigate to contact.html#message. Cancelling
// the navigation keeps the dataLayer inspectable on the page clicked.
const stayOnPage = (page) =>
  page.evaluate(() =>
    document.addEventListener("click", (e) => e.preventDefault()),
  );

const eventsNamed = (page, name) =>
  page.evaluate(
    (n) =>
      (window.dataLayer || [])
        .map((entry) => Array.from(entry))
        .filter((args) => args[0] === "event" && args[1] === n)
        .map((args) => args[2]),
    name,
  );

test.describe("request_consult_click GA4 event", () => {
  const CASES = [
    {
      name: "nav CTA",
      path: "/services.html",
      selector: '#nav .nav-actions [data-cta="request-consult"]',
      location: "nav",
    },
    {
      name: "hero button",
      path: "/index.html",
      selector: '.hero [data-cta="request-consult"]',
      location: "hero",
    },
    {
      name: "footer link",
      path: "/services.html",
      selector: 'footer [data-cta="request-consult"]',
      location: "FOOTER",
    },
  ];

  for (const { name, path, selector, location } of CASES) {
    test(`fires with link_location "${location}" from the ${name}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(path);
      await stayOnPage(page);
      await page.locator(selector).click();

      await expect
        .poll(() => eventsNamed(page, "request_consult_click"))
        .toEqual([{ link_location: location, page_path: path }]);
      // Counted once, not again as a message click.
      expect(await eventsNamed(page, "send_message_click")).toEqual([]);
    });
  }

  test("fires from the sticky pill with its data-cta-location", async ({
    page,
  }) => {
    await page.goto("/services.html");
    await stayOnPage(page);
    // Past the fold so the pill is visible; #practices holds no request
    // button.
    await page.locator("#practices").evaluate((el) => el.scrollIntoView());
    const sticky = page.locator("#stickyCta");
    await expect(sticky).toHaveClass(/visible/);
    await sticky.click();

    await expect
      .poll(() => eventsNamed(page, "request_consult_click"))
      .toEqual([{ link_location: "sticky", page_path: "/services.html" }]);
  });

  test("no book_consult event remains", async ({ page }) => {
    await page.goto("/index.html");
    await stayOnPage(page);
    await page.locator('.hero [data-cta="request-consult"]').click();
    await expect
      .poll(() => eventsNamed(page, "request_consult_click"))
      .toHaveLength(1);
    const names = await page.evaluate(() =>
      (window.dataLayer || [])
        .map((entry) => Array.from(entry))
        .filter((args) => args[0] === "event")
        .map((args) => args[1]),
    );
    expect(names.filter((n) => n.startsWith("book_consult"))).toEqual([]);
  });
});

test.describe("send_message_click GA4 event", () => {
  test("fires from a plain message link", async ({ page }) => {
    await page.goto("/index.html");
    // Cancel the navigation so the dataLayer can be inspected on this page.
    await page.evaluate(() =>
      document.addEventListener("click", (e) => e.preventDefault()),
    );
    await page.locator('.parent-note a[href="contact.html#message"]').click();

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
    await page.goto("/index.html");
    await page.locator("#quizStartBtn").click();
    await expect.poll(() => eventsNamed(page, "quiz_start")).toHaveLength(1);
    const [params] = await eventsNamed(page, "quiz_start");
    expect(params).toEqual({ page_path: "/index.html" });
  });

  test("quiz_complete sends the gap count and nothing about the answers", async ({
    page,
  }) => {
    await page.goto("/index.html");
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
    expect(params.page_path).toBe("/index.html");
  });

  test("an all-yes run reports zero gaps", async ({ page }) => {
    await page.goto("/index.html");
    await page.locator("#quizStartBtn").click();
    await answerAll(page, "yes");
    await expect.poll(() => eventsNamed(page, "quiz_complete")).toHaveLength(1);
    const [params] = await eventsNamed(page, "quiz_complete");
    expect(params.gap_count).toBe(0);
  });

  test("a consultation request from the quiz result is attributed to the quiz", async ({
    page,
  }) => {
    await page.goto("/index.html");
    await page.locator("#quizStartBtn").click();
    await answerAll(page, "no");
    await stayOnPage(page);
    await page.locator('#quizResultView [data-cta="request-consult"]').click();
    await expect
      .poll(async () =>
        (await eventsNamed(page, "request_consult_click")).map(
          (p) => p.link_location,
        ),
      )
      .toEqual(["quiz"]);
  });
});

// Audit #242: booking and questionnaire steps of the funnel. No invitee
// detail ever goes with either event.
test.describe("booking-confirmed GA4 events", () => {
  test.beforeEach(async ({ page }) => {
    await page
      .context()
      .route(/calendly\.com|jotform\.com/, (route) => route.abort());
  });

  test("consult_booked fires on a Calendly redirect and carries no invitee details", async ({
    page,
  }) => {
    await page.goto(
      "/booking-confirmed.html?invitee_email=jane%40example.com&event_start_time=2026-12-10T18%3A00%3A00Z",
    );
    await expect
      .poll(() => eventsNamed(page, "consult_booked"))
      .toHaveLength(1);
    const [params] = await eventsNamed(page, "consult_booked");
    expect(params).toEqual({ page_path: "/booking-confirmed.html" });
  });

  test("consult_booked does not fire on a direct visit", async ({ page }) => {
    await page.goto("/booking-confirmed.html");
    await page.waitForLoadState("load");
    expect(await eventsNamed(page, "consult_booked")).toHaveLength(0);
  });

  test("questionnaire_click fires when the questionnaire link is clicked", async ({
    page,
  }) => {
    await page.goto("/booking-confirmed.html");
    await stayOnPage(page);
    await page.locator("#prepQuestionnaire a").click();
    await expect
      .poll(() => eventsNamed(page, "questionnaire_click"))
      .toHaveLength(1);
  });
});

test.describe("GA4 and GTM loading", () => {
  const googleScripts = (page) =>
    page
      .locator('script[src*="googletagmanager.com"]')
      .evaluateAll((els) => els.map((el) => new URL(el.src).pathname));

  const configCalls = (page) =>
    page.evaluate(
      () =>
        (window.dataLayer || [])
          .map((entry) => Array.from(entry))
          .filter((args) => args[0] === "config").length,
    );

  test("off the live site, neither gtag.js nor GTM loads, but gtag() still queues", async ({
    page,
  }) => {
    await page.goto("/index.html");
    expect(await googleScripts(page)).toEqual([]);
    expect(await configCalls(page)).toBe(1);
  });

  test("on lehr-law.com, gtag.js and the GTM container both load", async ({
    page,
    baseURL,
  }) => {
    await gotoAsLiveSite(page, baseURL, "/index.html");
    expect((await googleScripts(page)).sort()).toEqual(["/gtag/js", "/gtm.js"]);
    expect(await configCalls(page)).toBe(1);
  });
});
