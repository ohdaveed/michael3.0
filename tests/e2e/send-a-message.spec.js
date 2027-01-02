import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import productContract from "../../public/js/product-contract.json" with { type: "json" };

// The contact form is a third-party Jotform iframe (form 261987912769074).
// These tests never hit the real Jotform service: submitting there would
// create real leads in Michael Lehr's intake on every test run. Instead the
// form URL is routed to a stand-in page served at the real origin, so the
// postMessage origin check in js/jotform-embed.js behaves as it does in
// production.

const FORM_ID = "261987912769074";
const FORM_ORIGIN = "https://form.jotform.com";

async function mockJotform(page) {
  await page.route(
    /googletagmanager\.com|fonts\.(googleapis|gstatic)\.com/,
    (route) => route.abort(),
  );
  await page.route(`${FORM_ORIGIN}/**`, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><html><body>mock jotform form</body></html>",
    }),
  );
}

async function waitForJotformFrame(page) {
  // The src attribute is set before the frame has navigated to it, so poll
  // for the frame itself rather than looking it up once.
  const frame = () =>
    page.frame({ url: new RegExp(`^${FORM_ORIGIN}/${FORM_ID}`) });
  await expect
    .poll(frame, { message: "mocked Jotform iframe should have loaded" })
    .toBeTruthy();
  return frame();
}

for (const javaScriptEnabled of [false, true]) {
  test.describe(`Contact recovery with javaScriptEnabled=${javaScriptEnabled}`, () => {
    test.use({ javaScriptEnabled, viewport: { width: 390, height: 844 } });

    test("keeps the form link and direct contact options visible", async ({
      page,
    }) => {
      await mockJotform(page);
      await page.route(/\.js(?:\?|$)/, (route) => route.abort());
      await page.goto("/contact.html#message");
      await expect(page.locator(".jotform-shell")).toBeHidden();
      for (const selector of ["#message", ".contact-info"])
        await expect(page.locator(selector)).toHaveCSS("opacity", "1");
      await expect(
        page.locator(".form-note--fallback a").first(),
      ).toBeInViewport();
      await expect(
        page.locator('.contact-info a[href^="tel:"]').first(),
      ).toBeVisible();
      await expect(
        page.locator('.form-note--fallback a[href^="mailto:"]'),
      ).toBeVisible();
    });
  });
}

test.describe("Contact page — send a message", () => {
  test("embeds the Jotform form with hidden fields and no service prefill by default", async ({
    page,
  }) => {
    await mockJotform(page);
    await page.goto("/contact.html");

    const iframe = page.locator("iframe.jotform-frame");
    await expect(iframe).toHaveAttribute("title", /request a consultation/i);
    await expect(iframe).toHaveAttribute("src", /form_source=lehr-law-contact/);
    const src = await iframe.getAttribute("src");
    expect(src.startsWith(`${FORM_ORIGIN}/${FORM_ID}?`)).toBe(true);
    expect(src).toContain("contract_version=3");
    expect(src).toContain("page=contact");
    expect(src).not.toContain("services=");
  });

  test("translates ?service=WILL_ONLY into services=Will%20Only", async ({
    page,
  }) => {
    const product = productContract.products.find(
      (p) => p.code === "WILL_ONLY",
    );
    expect(product.label).toBe("Will Only");
    await mockJotform(page);
    await page.goto("/contact.html?service=WILL_ONLY");

    await expect(page.locator("iframe.jotform-frame")).toHaveAttribute(
      "src",
      /[?&]services=Will%20Only(&|$)/,
    );
  });

  test("ignores an unknown ?service= code", async ({ page }) => {
    await mockJotform(page);
    await page.goto("/contact.html?service=NOT_A_CODE");

    const iframe = page.locator("iframe.jotform-frame");
    await expect(iframe).toHaveAttribute("src", /page=contact/);
    expect(await iframe.getAttribute("src")).not.toContain("services=");
  });

  test("resizes the iframe on a setHeight message from form.jotform.com and ignores other origins", async ({
    page,
  }) => {
    await mockJotform(page);
    await page.goto("/contact.html");
    const frame = await waitForJotformFrame(page);
    const iframe = page.locator("iframe.jotform-frame");
    const height = () =>
      iframe.evaluate((el) => Math.round(el.getBoundingClientRect().height));

    // Posted from inside the form.jotform.com-origin frame, in the format
    // the spike observed from the real form.
    await frame.evaluate((id) => {
      window.parent.postMessage(`setHeight:1234:${id}`, "*");
    }, FORM_ID);
    await expect.poll(height).toBe(1234);
    // Jotform's <body> is always its window's height plus a 16px margin, so
    // the frame would show its own scrollbar at any height.
    await expect(iframe).toHaveAttribute("scrolling", "no");

    // Same message from this page's own origin: ignored.
    await page.evaluate((id) => {
      window.postMessage(`setHeight:300:${id}`, "*");
    }, FORM_ID);
    // A different form's height from the right origin: ignored.
    await frame.evaluate(() => {
      window.parent.postMessage("setHeight:400:999999999999999", "*");
    });
    // A round trip through the frame so both messages above have arrived.
    await frame.evaluate(() => new Promise((r) => setTimeout(r, 100)));
    expect(await height()).toBe(1234);
  });

  test("fallback and noscript links point at the hosted Jotform form", async ({
    page,
  }) => {
    await mockJotform(page);
    await page.goto("/contact.html");

    await expect(
      page.locator(".form-note--fallback a[target=_blank]"),
    ).toHaveAttribute(
      "href",
      `${FORM_ORIGIN}/${FORM_ID}?form_source=lehr-law-contact&contract_version=3&page=contact-link`,
    );
    const html = await page.content();
    expect(html).toContain(
      `${FORM_ORIGIN}/${FORM_ID}?form_source=lehr-law-contact&amp;contract_version=3&amp;page=contact-noscript`,
    );
    expect(html).not.toContain("tally.so");
  });

  test("contact page has no Calendly link or booking card", async ({
    page,
  }) => {
    await mockJotform(page);
    await page.goto("/contact.html");

    await expect(page.locator("main a[href*='calendly.com']")).toHaveCount(0);
    await expect(page.locator(".contact-book-card")).toHaveCount(0);
    await expect(page.locator("main #book")).toHaveCount(0);
  });

  test("points clients and general enquiries from the form to Direct Contact", async ({
    page,
  }) => {
    await mockJotform(page);
    await page.goto("/contact.html");

    const intro = page.locator("#message .form-note--intro a");
    await expect(intro).toHaveAttribute("href", "#direct-contact");
    await expect(page.locator("#direct-contact")).toHaveText("Direct Contact");
  });

  test("shows a loading status until the form reports its height", async ({
    page,
  }) => {
    await mockJotform(page);
    await page.goto("/contact.html");
    const status = page.locator("[data-jotform-status]");
    await expect(status).toBeVisible();
    await expect(status).toHaveText("Loading the request form…");
    await expect(status).toHaveAttribute("role", "status");
    // A form-shaped placeholder fills the empty frame, hidden from AT.
    const skeleton = page.locator(".jotform-skeleton");
    await expect(skeleton).toBeVisible();
    await expect(skeleton).toHaveAttribute("aria-hidden", "true");

    const frame = await waitForJotformFrame(page);
    await frame.evaluate((id) => {
      window.parent.postMessage(`setHeight:900:${id}`, "*");
    }, FORM_ID);
    await expect(page.locator(".jotform-shell")).toHaveAttribute(
      "data-state",
      "ready",
    );
    await expect(status).toBeHidden();
    await expect(skeleton).toBeHidden();
  });

  test("points to the fallback links when the form is slow to render", async ({
    page,
  }) => {
    await page.clock.install();
    await mockJotform(page);
    await page.goto("/contact.html");
    const status = page.locator("[data-jotform-status]");
    await expect(status).toHaveText("Loading the request form…");

    // The mocked form never posts a height, as when Jotform hangs.
    await page.clock.fastForward(10_000);
    await expect(page.locator(".jotform-shell")).toHaveAttribute(
      "data-state",
      "slow",
    );
    await expect(status).toBeVisible();
    await expect(status).toContainText("taking longer than usual");
    // The collapsed box shows only the status line, not the placeholder.
    await expect(page.locator(".jotform-skeleton")).toBeHidden();
    await expect(page.locator(".form-note--fallback a").first()).toBeVisible();

    // A form that renders late still takes over the box.
    const frame = await waitForJotformFrame(page);
    await frame.evaluate((id) => {
      window.parent.postMessage(`setHeight:900:${id}`, "*");
    }, FORM_ID);
    await expect(page.locator(".jotform-shell")).toHaveAttribute(
      "data-state",
      "ready",
    );
    await expect(status).toBeHidden();
    await expect
      .poll(() =>
        page
          .locator("iframe.jotform-frame")
          .evaluate((el) => Math.round(el.getBoundingClientRect().height)),
      )
      .toBe(900);
  });
});

test.describe("Thank-you page", () => {
  test.beforeEach(async ({ page }) => {
    await page.route(
      /googletagmanager\.com|fonts\.(googleapis|gstatic)\.com/,
      (route) => route.abort(),
    );
  });

  const leadEvents = (page, name = "generate_lead") =>
    page.evaluate(
      (eventName) =>
        (window.dataLayer || [])
          .map((entry) => Array.from(entry))
          .filter((args) => args[0] === "event" && args[1] === eventName),
      name,
    );
  const adsConversion = "conversion_event_submit_lead_form";

  test("is reachable directly and excluded from indexing", async ({ page }) => {
    const response = await page.goto("/thank-you.html");
    expect(response.status()).toBe(200);
    await expect(page).toHaveTitle(/Message Received/);
    await expect(page.locator(".thank-you-hero")).toContainText(
      "haven't heard back",
    );
    await expect(page.locator(".thank-you-hero")).not.toContainText(
      "is on its way",
    );
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      "noindex, follow",
    );
  });

  test("thank-you.html?lead=jotform fires generate_lead once and strips lead= from the URL", async ({
    page,
  }) => {
    await page.goto("/thank-you.html?lead=jotform&utm_source=test#top");

    await expect.poll(() => page.url()).not.toContain("lead=");
    expect(new URL(page.url()).search).toBe("?utm_source=test");
    expect(new URL(page.url()).hash).toBe("#top");

    const events = await leadEvents(page);
    expect(events).toHaveLength(1);
    expect(events[0][2].method).toBe("contact_form");
    // Codes only: nothing beyond the method and the page path.
    expect(Object.keys(events[0][2]).sort()).toEqual(["method", "page_path"]);

    // The Google Ads lead-form conversion fires once, with the same codes.
    const conversions = await leadEvents(page, adsConversion);
    expect(conversions).toHaveLength(1);
    expect(Object.keys(conversions[0][2]).sort()).toEqual([
      "method",
      "page_path",
    ]);

    // A reload of the cleaned URL does not count the lead again.
    await page.reload();
    expect(await leadEvents(page)).toHaveLength(0);
    expect(await leadEvents(page, adsConversion)).toHaveLength(0);
  });

  test("the page_view location GA receives leaves out lead=", async ({
    page,
  }) => {
    await page.goto("/thank-you.html?lead=jotform&utm_source=test");
    const location = await page.evaluate(() => {
      const config = Array.from(window.dataLayer, (entry) =>
        Array.from(entry),
      ).find((entry) => entry[0] === "config");
      return config?.[2]?.page_location;
    });
    expect(location).toBeTruthy();
    expect(location).not.toContain("lead=");
    expect(location).toContain("utm_source=test");
  });

  test("thank-you.html without lead= fires no lead events", async ({
    page,
  }) => {
    await page.goto("/thank-you.html");
    // Let main.js and its imports finish running.
    await page.waitForLoadState("load");
    expect(await leadEvents(page)).toHaveLength(0);
    expect(await leadEvents(page, adsConversion)).toHaveLength(0);
  });
});

// Neither the dev server nor `vite preview` applies public/.htaccess, so a
// browser test never sees the production CSP. Submitting the form navigates
// the iframe from form.jotform.com to submit.jotform.com, and the parent
// page's frame-src governs that navigation too: without the submit origin,
// every lead is blocked in production while every other test stays green.
test("the production CSP frames both Jotform origins", () => {
  const htaccess = readFileSync(
    new URL("../../public/.htaccess", import.meta.url),
    "utf8",
  );
  const frameSrc = htaccess.match(/frame-src ([^;"]*)/)?.[1].split(/\s+/);
  expect(frameSrc).toEqual(
    expect.arrayContaining([
      "https://form.jotform.com",
      "https://submit.jotform.com",
    ]),
  );
});

// Audit #242: the request funnel is measurable from form view onwards.
test("consult_form_view fires once when the form renders, with the service code only", async ({
  page,
}) => {
  await mockJotform(page);
  await page.goto("/contact.html?service=PROBATE_ADMINISTRATION");
  const frame = await waitForJotformFrame(page);
  for (const h of [900, 1200]) {
    await frame.evaluate(
      ([id, px]) => window.parent.postMessage(`setHeight:${px}:${id}`, "*"),
      [FORM_ID, h],
    );
  }
  await expect(page.locator(".jotform-shell")).toHaveAttribute(
    "data-state",
    "ready",
  );
  const events = () =>
    page.evaluate(() =>
      (window.dataLayer || [])
        .map((entry) => Array.from(entry))
        .filter((a) => a[0] === "event" && a[1] === "consult_form_view")
        .map((a) => a[2]),
    );
  await expect.poll(events).toHaveLength(1);
  expect((await events())[0]).toEqual({
    service: "PROBATE_ADMINISTRATION",
    page_path: "/contact.html",
  });
});
