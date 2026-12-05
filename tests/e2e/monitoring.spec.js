import { test, expect } from "./fixtures.js";

// Real-user performance (web-vitals → GA4) and JavaScript error reporting
// (js_error → GA4). Both go through analytics.js sendEvent(), so the same
// rule holds: codes, counts and locations, never what a visitor typed.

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

// Runs code from a same-origin script URL, as the site's own bundle does.
// (addScriptTag's inline scripts report an empty filename, which the
// reporter drops along with cross-origin "Script error." noise.)
function runOurScript(page, code) {
  return page.evaluate((source) => {
    const script = document.createElement("script");
    script.src = URL.createObjectURL(
      new Blob([source], { type: "text/javascript" }),
    );
    document.head.append(script);
  }, code);
}

// web-vitals starts its CLS and LCP observers only once it has seen first
// contentful paint, and ignores a page that was hidden before then. The
// production build reaches `load` fast enough that a test can hide the page
// or click before that has happened, so wait for the paint entry and let
// the observers' queued callbacks run first.
async function waitForVitalsReady(page) {
  await page.waitForFunction(
    () => performance.getEntriesByName("first-contentful-paint").length > 0,
  );
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => setTimeout(resolve, 0)),
        ),
      ),
  );
}

// web-vitals reports CLS (and the final INP) when the page is hidden.
async function hidePage(page) {
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pagehide"));
  });
}

test.describe("Core Web Vitals reach GA4", () => {
  test("LCP is reported once the visitor interacts", async ({ page }) => {
    await page.goto("/services.html");
    await page.waitForLoadState("load");
    await waitForVitalsReady(page);
    // LCP is final at the first input; a click on plain text is enough.
    await page.locator("h1").click();

    await expect.poll(() => eventsNamed(page, "LCP")).toHaveLength(1);
    const [params] = await eventsNamed(page, "LCP");
    expect(Object.keys(params).sort()).toEqual([
      "metric_id",
      "metric_rating",
      "metric_value",
      "page_path",
      "value",
    ]);
    expect(params.metric_value).toBeGreaterThan(0);
    expect(["good", "needs-improvement", "poor"]).toContain(
      params.metric_rating,
    );
    expect(params.page_path).toBe("/services.html");
  });

  test("CLS is reported when the page is hidden", async ({ page }) => {
    await page.goto("/index.html");
    await page.waitForLoadState("load");
    await waitForVitalsReady(page);
    await hidePage(page);
    await expect.poll(() => eventsNamed(page, "CLS")).toHaveLength(1);
    const [params] = await eventsNamed(page, "CLS");
    expect(params.metric_value).toBeGreaterThanOrEqual(0);
    // GA4 sums `value` as an integer; CLS is a unitless fraction, so it
    // is sent x1000. On the first report the delta equals the value.
    expect(params.value).toBe(Math.round(params.metric_value * 1000));
  });
});

test.describe("JavaScript errors reach GA4 as js_error", () => {
  test("an uncaught error is reported with contact details scrubbed", async ({
    page,
  }) => {
    await page.goto("/index.html");
    await runOurScript(
      page,
      'setTimeout(function () { throw new Error("Calc failed for jane@example.com (415) 555-0134"); });',
    );

    await expect.poll(() => eventsNamed(page, "js_error")).toHaveLength(1);
    const [params] = await eventsNamed(page, "js_error");
    expect(Object.keys(params).sort()).toEqual([
      "error_message",
      "error_source",
      "page_path",
    ]);
    expect(params.error_message).toContain("Calc failed for");
    expect(params.error_message).not.toContain("jane@example.com");
    expect(params.error_message).not.toMatch(/555/);
    expect(params.error_message.length).toBeLessThanOrEqual(100);
    expect(params.page_path).toBe("/index.html");
  });

  test("an unhandled promise rejection is reported", async ({ page }) => {
    await page.goto("/index.html");
    await runOurScript(
      page,
      'Promise.reject(new Error("Calendly frame failed"));',
    );
    await expect
      .poll(async () =>
        (await eventsNamed(page, "js_error")).map((p) => p.error_message),
      )
      .toEqual(["Calendly frame failed"]);
    const [params] = await eventsNamed(page, "js_error");
    expect(params.error_source).toBe("promise");
  });

  test("errors from other origins (extensions, third parties) are ignored", async ({
    page,
  }) => {
    await page.goto("/index.html");
    await page.evaluate(() => {
      window.dispatchEvent(
        new ErrorEvent("error", {
          message: "extension noise",
          filename: "chrome-extension://abcdef/content.js",
          lineno: 1,
        }),
      );
      window.dispatchEvent(
        new ErrorEvent("error", { message: "Script error.", filename: "" }),
      );
    });
    // A same-origin error afterwards proves the listener was live.
    await runOurScript(
      page,
      'setTimeout(function () { throw new Error("ours"); });',
    );
    await expect
      .poll(async () =>
        (await eventsNamed(page, "js_error")).map((p) => p.error_message),
      )
      .toEqual(["ours"]);
  });

  test("a page reports at most five errors", async ({ page }) => {
    await page.goto("/index.html");
    await runOurScript(
      page,
      'for (var i = 0; i < 12; i++) setTimeout(function () { throw new Error("loop"); });' +
        // Timers run in order, so once this one has run all 12 have thrown.
        "setTimeout(function () { window.__errorsDone = true; });",
    );
    await page.waitForFunction(() => window.__errorsDone === true);
    expect(await eventsNamed(page, "js_error")).toHaveLength(5);
  });

  test("the built pages raise no errors of their own", async ({ page }) => {
    for (const path of ["/index.html", "/services.html", "/faq.html"]) {
      await page.goto(path);
      await page.waitForLoadState("load");
      expect(await eventsNamed(page, "js_error"), path).toEqual([]);
    }
  });
});
