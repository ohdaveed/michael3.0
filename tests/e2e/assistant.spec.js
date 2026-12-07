import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./fixtures.js";
import {
  TRUST_PACKAGE_PRICE_DISPLAY,
  TRUST_PACKAGE_COUPLE_PRICE_DISPLAY,
  WILL_ONLY_PRICE_DISPLAY,
  TRUST_AMENDMENT_PRICE_DISPLAY,
} from "../../public/js/pricing.js";
import { REPLY_TIME } from "../../public/js/reply-time.js";

const PAGES_WITH_ASSISTANT = ["/index.html", "/services.html", "/probate.html"];
const PAGES_WITHOUT_ASSISTANT = [
  "/contact.html",
  "/thank-you.html",
  "/booking-confirmed.html",
  "/404.html",
];
const BLOCKED_THIRD_PARTY_HOST =
  /googletagmanager\.com|fonts\.(googleapis|gstatic)\.com/;

function trackErrors(
  page,
  { allowChatLeadNetworkError = false, allowFaqIndexError = false } = {},
) {
  const pageErrors = [];
  const consoleErrors = [];

  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const url = msg.location()?.url || "";
    if (BLOCKED_THIRD_PARTY_HOST.test(url)) return;
    if (allowChatLeadNetworkError && url.includes("/api/chat-lead")) return;
    if (allowFaqIndexError && /virtual:faq-index|_virtual_faq-index/.test(url))
      return;
    consoleErrors.push(`${msg.text()} (${url || "unknown"})`);
  });

  return { pageErrors, consoleErrors };
}

async function mockTally(page) {
  await page.route("https://tally.so/widgets/embed.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.Tally = { loadEmbeds() {
        document.querySelectorAll("iframe[data-tally-src]").forEach((iframe) => {
          if (!iframe.src) iframe.src = iframe.dataset.tallySrc;
        });
      } };`,
    }),
  );
  await page.route("https://tally.so/embed/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><html><body>mock tally form</body></html>",
    }),
  );
}

async function collectShortVisibleButtons(dialog) {
  return dialog.locator("button").evaluateAll((buttons) =>
    buttons
      .filter(
        (btn) =>
          !btn.closest("[hidden]") && getComputedStyle(btn).display !== "none",
      )
      .map((btn) => ({
        id: btn.id || btn.textContent.trim(),
        height: btn.getBoundingClientRect().height,
      }))
      .filter((item) => item.height < 44),
  );
}

test.describe("Website assistant", () => {
  test("replaces Clio Grow with the assistant launcher button on main pages and omits it on dedicated form/utility pages", async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await mockTally(page);

    for (const path of PAGES_WITH_ASSISTANT) {
      await page.goto(path);
      await expect(
        page.locator('head script[src*="grow.clio.com"]'),
        path,
      ).toHaveCount(0);

      const launcher = page.locator("#stickyMessage");
      await expect(launcher, path).toHaveCount(1);
      await expect(launcher, path).toBeVisible();
      await expect(launcher, path).toHaveJSProperty("tagName", "BUTTON");
      await expect(launcher, path).toHaveAttribute("aria-haspopup", "dialog");
    }

    for (const path of PAGES_WITHOUT_ASSISTANT) {
      await page.goto(path);
      await expect(
        page.locator('head script[src*="grow.clio.com"]'),
        path,
      ).toHaveCount(0);
      await expect(page.locator("#stickyMessage"), path).toHaveCount(0);
    }

    expect(errors).toEqual({ pageErrors: [], consoleErrors: [] });
  });

  test("lazily loads the drawer on click, renders the automated-assistant disclosure, and sets aria-expanded", async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto("/index.html");

    const launcher = page.locator("#stickyMessage");
    await expect(page.locator("#siteAssistantDialog")).toHaveCount(0);
    await expect(launcher).toHaveAttribute("aria-expanded", "false");

    await launcher.click();

    const dialog = page.locator("#siteAssistantDialog");
    await expect(dialog).toBeVisible();
    await expect(launcher).toHaveAttribute("aria-expanded", "true");

    const disclosure = dialog.locator(".assistant-disclosure");
    await expect(disclosure).toBeVisible();
    await expect(disclosure).toContainText(
      /automated assistant.*not a live attorney/i,
    );
    await expect(disclosure).toContainText(/not legal advice/i);
    await expect(disclosure).toContainText(
      /does not create an attorney-client relationship/i,
    );

    expect(errors).toEqual({ pageErrors: [], consoleErrors: [] });
  });

  test("orders topics per page and keeps planning and fee copy consistent with pricing.js", async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto("/probate.html");
    await page.locator("#stickyMessage").click();

    const firstTopic = page
      .locator("#assistantTopicList .assistant-topic-btn")
      .first();
    await expect(firstTopic).toHaveAttribute("data-topic-id", "probate-admin");
    await expect(firstTopic).toContainText("Probate or trust administration");

    await page.goto("/index.html");
    await page.locator("#stickyMessage").click();

    await page
      .locator('#assistantTopicList button[data-topic-id="planning"]')
      .click();
    await expect(page.locator("#assistantTopicView")).toBeVisible();
    await expect(page.locator("#assistantTopicDetails")).toContainText(
      TRUST_PACKAGE_PRICE_DISPLAY,
    );
    await expect(page.locator("#assistantTopicDetails")).toContainText(
      TRUST_PACKAGE_COUPLE_PRICE_DISPLAY,
    );
    await expect(page.locator("#assistantTopicDetails")).toContainText(
      WILL_ONLY_PRICE_DISPLAY,
    );
    await expect(page.locator("#assistantTopicDetails")).toContainText(
      TRUST_AMENDMENT_PRICE_DISPLAY,
    );
    await expect(page.locator("#assistantTopicDetails")).not.toContainText(
      /starting at \$[0-9,]+\+/i,
    );

    await page.locator("#assistantTopicBackBtn").click();
    await page
      .locator('#assistantTopicList button[data-topic-id="fees"]')
      .click();
    await expect(page.locator("#assistantTopicSummary")).toContainText(
      `usually replies to messages within ${REPLY_TIME}`,
    );
    await expect(page.locator("#assistantTopicDetails")).not.toContainText(
      /starting at \$[0-9,]+\+/i,
    );
    await expect(
      page.locator(
        '#assistantTopicLinks a[href="services.html#which-service"]',
      ),
    ).toBeVisible();

    await page.locator("#assistantTopicBackBtn").click();
    await page
      .locator('#assistantTopicList button[data-topic-id="existing-plan"]')
      .click();
    await expect(page.locator("#assistantTopicDetails")).toContainText(
      TRUST_AMENDMENT_PRICE_DISPLAY,
    );
    await expect(page.locator("#assistantTopicDetails")).not.toContainText(
      /start(?:ing)? at \$[0-9,]+\+/i,
    );
    await expect(page.locator("#assistantTopicDetails")).toContainText(
      new RegExp(
        `Trust amendments \\(${TRUST_AMENDMENT_PRICE_DISPLAY.replace(/[+$]/g, "\\$&")}\\) [a-z]+`,
      ),
    );

    expect(errors).toEqual({ pageErrors: [], consoleErrors: [] });
  });

  test("searches FAQs for Medi-Cal and hands off unmatched queries to the prefilled follow-up form", async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto("/index.html");
    await page.locator("#stickyMessage").click();

    const searchInput = page.locator("#assistantFaqSearch");
    await searchInput.fill("Medi-Cal");

    const results = page.locator("#assistantFaqResults");
    await expect(results).toBeVisible();
    await expect(results).toContainText(/Medi-Cal/i);
    await expect(results.locator('a[href="faq.html#medi-cal"]')).toBeVisible();

    await searchInput.fill("zzzznonexistent");
    await expect(results).toContainText("No FAQ entry matched that search.");

    const emptyAskBtn = page.locator("#assistantEmptyAskBtn");
    await expect(emptyAskBtn).toBeVisible();
    await emptyAskBtn.click();

    await expect(page.locator("#assistantFormView")).toBeVisible();
    await expect(page.locator("#assistantMessage")).toHaveValue(
      "zzzznonexistent",
    );

    await page.locator("#assistantFormBackBtn").click();
    await page
      .locator('#assistantTopicList button[data-topic-id="planning"]')
      .click();
    await page.locator("#assistantTopicActions button").click();
    await expect(page.locator("#assistantFormView")).toBeVisible();
    await expect(page.locator("#assistantMessage")).toHaveValue("");

    expect(errors).toEqual({ pageErrors: [], consoleErrors: [] });
  });

  test("announces search fallback status in #assistantFaqStatus when FAQ index fails to load", async ({
    page,
  }) => {
    const errors = trackErrors(page, { allowFaqIndexError: true });
    await page.route(/virtual:faq-index|_virtual_faq-index/, (route) =>
      route.abort("failed"),
    );

    await page.goto("/index.html");
    await page.locator("#stickyMessage").click();
    await page.locator("#assistantFaqSearch").fill("living trust");

    await expect(page.locator("#assistantFaqResults")).toContainText(
      "FAQ search could not load right now.",
    );
    await expect(page.locator("#assistantFaqStatus")).toHaveText(
      "FAQ search could not load right now.",
    );

    expect(errors).toEqual({ pageErrors: [], consoleErrors: [] });
  });

  test("submits a lead with the expected JSON payload, shows confirmation, and logs PII-free GA4 generate_lead", async ({
    page,
  }) => {
    const errors = trackErrors(page);
    let capturedBody = null;
    await page.route("**/api/chat-lead", async (route) => {
      capturedBody = route.request().postDataJSON();
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, submissionId: "test-1" }),
      });
    });

    await page.goto("/index.html");
    await page.locator("#stickyMessage").click();

    await page
      .locator('#assistantTopicList button[data-topic-id="planning"]')
      .click();
    await page.locator("#assistantTopicActions button").click();
    await expect(page.locator("#assistantFormView")).toBeVisible();
    await expect(page.locator(".assistant-form-intro")).toContainText(
      `usually replies within ${REPLY_TIME}`,
    );

    await page.locator("#assistantFirstName").fill("Jane");
    await page.locator("#assistantLastName").fill("Doe");
    await page.locator("#assistantEmail").fill("jane.doe@example.com");
    await page.locator("#assistantPhone").fill("(415) 555-0199");
    await page
      .locator("#assistantMessage")
      .fill("Need help setting up a family trust.");

    await page.locator("#assistantSubmitBtn").click();

    const successView = page.locator("#assistantSuccessView");
    await expect(successView).toBeVisible();
    await expect(page.locator("#assistantSuccessTitle")).toHaveText(
      "Message sent to Michael",
    );
    await expect(successView).toContainText(REPLY_TIME);

    expect(capturedBody).toEqual({
      firstName: "Jane",
      lastName: "Doe",
      email: "jane.doe@example.com",
      phone: "(415) 555-0199",
      serviceCode: "TRUST_PACKAGE",
      topic: "planning",
      message: "Need help setting up a family trust.",
      referringUrl: page.url(),
      website: "",
    });

    const leadEvents = await page.evaluate(() =>
      (window.dataLayer || [])
        .map((entry) => Array.from(entry))
        .filter((args) => args[0] === "event" && args[1] === "generate_lead")
        .map((args) => args[2]),
    );
    expect(leadEvents).toEqual([
      {
        method: "website_assistant",
        service_code: "TRUST_PACKAGE",
        page_path: "/index.html",
      },
    ]);

    const serializedDataLayer = await page.evaluate(() =>
      JSON.stringify(
        (window.dataLayer || []).map((entry) =>
          typeof entry?.length === "number" ? Array.from(entry) : entry,
        ),
      ),
    );
    for (const pii of [
      "Jane",
      "Doe",
      "jane.doe@example.com",
      "555-0199",
      "family trust",
    ]) {
      expect(serializedDataLayer).not.toContain(pii);
    }

    await page.locator("#assistantCloseBtn").click();
    await expect(page.locator("#siteAssistantDialog")).toBeHidden();
    await page.locator("#stickyMessage").click();
    await expect(page.locator("#assistantHomeView")).toBeVisible();
    await expect(successView).toBeHidden();

    await page.locator("#assistantHomeFollowupBtn").click();
    await expect(page.locator("#assistantFirstName")).toHaveValue("");
    await expect(page.locator("#assistantMessage")).toHaveValue("");
    await expect(page.locator("#assistantService")).toHaveValue(
      "NOT_SURE_OTHER",
    );

    expect(errors).toEqual({ pageErrors: [], consoleErrors: [] });
  });

  test("clamps referringUrl to 500 characters when query parameters make window.location.href longer", async ({
    page,
  }) => {
    const errors = trackErrors(page);
    let capturedBody = null;
    await page.route("**/api/chat-lead", async (route) => {
      capturedBody = route.request().postDataJSON();
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, submissionId: "test-long-url" }),
      });
    });

    await page.goto("/index.html");
    const longQuery = `?utm_campaign=${"a".repeat(520)}`;
    await page.evaluate(
      (suffix) => window.history.replaceState(null, "", `/index.html${suffix}`),
      longQuery,
    );

    await page.locator("#stickyMessage").click();
    await page.locator("#assistantHomeFollowupBtn").click();
    await page.locator("#assistantFirstName").fill("Jordan");
    await page.locator("#assistantLastName").fill("Lee");
    await page.locator("#assistantEmail").fill("jordan@example.com");
    await page
      .locator("#assistantMessage")
      .fill("Question from a campaign link.");
    await page.locator("#assistantSubmitBtn").click();

    await expect(page.locator("#assistantSuccessView")).toBeVisible();
    expect(capturedBody.referringUrl.length).toBeLessThanOrEqual(500);
    expect(capturedBody.referringUrl).toBe(
      new URL("/index.html", page.url()).href,
    );

    expect(errors).toEqual({ pageErrors: [], consoleErrors: [] });
  });

  test("preserves form inputs, prevents double submit with aria-disabled, focuses alert, and shows fallback links on 502 error", async ({
    page,
  }) => {
    const errors = trackErrors(page, { allowChatLeadNetworkError: true });
    await mockTally(page);
    let requestCount = 0;
    let releaseRequest;
    const gate = new Promise((resolve) => {
      releaseRequest = resolve;
    });
    await page.route("**/api/chat-lead", async (route) => {
      requestCount += 1;
      await gate;
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, error: "Upstream unavailable" }),
      });
    });

    await page.goto("/index.html");
    await page.locator("#stickyMessage").click();
    await page.locator("#assistantHomeFollowupBtn").click();

    await page.locator("#assistantFirstName").fill("Alex");
    await page.locator("#assistantLastName").fill("Rivera");
    await page.locator("#assistantEmail").fill("alex@example.com");
    await page.locator("#assistantPhone").fill("415-555-0142");
    await page.locator("#assistantService").selectOption("WILL_ONLY");
    await page
      .locator("#assistantMessage")
      .fill("Interested in a simple will.");

    const submitBtn = page.locator("#assistantSubmitBtn");
    await submitBtn.click();
    await expect(submitBtn).toHaveAttribute("aria-disabled", "true");
    await expect(submitBtn).toHaveJSProperty("disabled", false);
    await expect(submitBtn).toBeFocused();
    await page.keyboard.press("Enter");
    await submitBtn.evaluate((btn) => btn.click());
    expect(requestCount).toBe(1);

    releaseRequest();

    const alert = page.locator("#assistantFormAlert");
    await expect(alert).toBeVisible();
    await expect(alert).toHaveAttribute("role", "alert");
    await expect(alert).toHaveAttribute("tabindex", "-1");
    await expect(alert).toBeFocused();
    await expect(submitBtn).toBeEnabled();
    await expect(submitBtn).not.toHaveAttribute("aria-disabled", "true");
    await expect(submitBtn).toHaveText("Send to Michael");

    await expect(page.locator("#assistantFirstName")).toHaveValue("Alex");
    await expect(page.locator("#assistantLastName")).toHaveValue("Rivera");
    await expect(page.locator("#assistantEmail")).toHaveValue(
      "alex@example.com",
    );
    await expect(page.locator("#assistantPhone")).toHaveValue("415-555-0142");
    await expect(page.locator("#assistantService")).toHaveValue("WILL_ONLY");
    await expect(page.locator("#assistantMessage")).toHaveValue(
      "Interested in a simple will.",
    );

    const phoneLink = alert.locator('a[href="tel:+14158001795"]');
    await expect(phoneLink).toBeVisible();
    await expect(phoneLink).toHaveText("(415) 800-1795");

    const contactLink = alert.locator('a[href="contact.html#message"]');
    await expect(contactLink).toBeVisible();
    await contactLink.click();
    await expect(page).toHaveURL(/\/contact\.html#message$/);
    await expect(page.locator("#message")).toBeAttached();

    expect(errors).toEqual({ pageErrors: [], consoleErrors: [] });
  });

  test("preserves form inputs and shows fallback alert links on network failure", async ({
    page,
  }) => {
    const errors = trackErrors(page, { allowChatLeadNetworkError: true });
    await page.route("**/api/chat-lead", (route) => route.abort("failed"));

    await page.goto("/index.html");
    await page.locator("#stickyMessage").click();
    await page.locator("#assistantHomeFollowupBtn").click();

    await page.locator("#assistantFirstName").fill("Sam");
    await page.locator("#assistantLastName").fill("Chen");
    await page.locator("#assistantPhone").fill("(415) 555-0188");
    await page
      .locator("#assistantMessage")
      .fill("Question about amending a trust.");

    const submitBtn = page.locator("#assistantSubmitBtn");
    await submitBtn.click();

    const alert = page.locator("#assistantFormAlert");
    await expect(alert).toBeVisible();
    await expect(alert).toHaveAttribute("role", "alert");
    await expect(alert).toBeFocused();
    await expect(submitBtn).toBeEnabled();
    await expect(submitBtn).not.toHaveAttribute("aria-disabled", "true");
    await expect(page.locator("#assistantFirstName")).toHaveValue("Sam");
    await expect(page.locator("#assistantLastName")).toHaveValue("Chen");
    await expect(page.locator("#assistantPhone")).toHaveValue("(415) 555-0188");
    await expect(page.locator("#assistantMessage")).toHaveValue(
      "Question about amending a trust.",
    );
    await expect(alert.locator('a[href="contact.html#message"]')).toBeVisible();
    await expect(alert.locator('a[href="tel:+14158001795"]')).toBeVisible();

    expect(errors).toEqual({ pageErrors: [], consoleErrors: [] });
  });

  test("fits mobile 375x812 without overflow, keeps all visible buttons >= 44px, hides covered launcher, ignores scroll, and closes on Escape with focus restored", async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.route("**/api/chat-lead", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, submissionId: "mobile-1" }),
      }),
    );
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/index.html");

    const launcher = page.locator("#stickyMessage");
    await expect(launcher).toBeVisible();
    await launcher.click();

    const dialog = page.locator("#siteAssistantDialog");
    await expect(dialog).toBeVisible();
    await expect(launcher).toBeHidden();

    await page.locator("#assistantCloseBtn").focus();
    await page.keyboard.press("Shift+Tab");
    await expect(launcher).not.toBeFocused();

    const fitsViewport = () =>
      page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      );
    const fitsDialog = () =>
      dialog.evaluate((el) => el.scrollWidth <= el.clientWidth);

    expect(await fitsViewport()).toBe(true);
    expect(await fitsDialog()).toBe(true);
    expect(await collectShortVisibleButtons(dialog)).toEqual([]);

    await page.locator("#assistantFaqSearch").fill("zzzznonexistent");
    await expect(page.locator("#assistantFaqClear")).toBeVisible();
    await expect(page.locator("#assistantEmptyAskBtn")).toBeVisible();
    expect(await fitsViewport()).toBe(true);
    expect(await fitsDialog()).toBe(true);
    expect(await collectShortVisibleButtons(dialog)).toEqual([]);
    await page.locator("#assistantFaqClear").click();

    await page
      .locator('#assistantTopicList button[data-topic-id="planning"]')
      .click();
    await expect(page.locator("#assistantTopicView")).toBeVisible();
    expect(await fitsViewport()).toBe(true);
    expect(await fitsDialog()).toBe(true);
    expect(await collectShortVisibleButtons(dialog)).toEqual([]);

    await page.locator("#assistantTopicActions button").click();
    await expect(page.locator("#assistantFormView")).toBeVisible();
    expect(await fitsViewport()).toBe(true);
    expect(await fitsDialog()).toBe(true);
    expect(await collectShortVisibleButtons(dialog)).toEqual([]);

    await page.locator("#assistantFirstName").fill("Taylor");
    await page.locator("#assistantLastName").fill("Ng");
    await page.locator("#assistantEmail").fill("taylor@example.com");
    await page.locator("#assistantMessage").fill("Mobile follow-up test.");
    await page.locator("#assistantSubmitBtn").click();

    await expect(page.locator("#assistantSuccessView")).toBeVisible();
    await expect(page.locator("#assistantSuccessHomeBtn")).toBeVisible();
    expect(await fitsViewport()).toBe(true);
    expect(await fitsDialog()).toBe(true);
    expect(await collectShortVisibleButtons(dialog)).toEqual([]);

    await page.evaluate(async () => {
      window.scrollBy({ top: 400, behavior: "instant" });
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r)),
      );
    });
    await expect(dialog).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(launcher).toBeFocused();
    await expect(launcher).toHaveClass(/visible/);
    await expect(launcher).toBeVisible();
    await expect(launcher).toHaveAttribute("aria-expanded", "false");

    await launcher.blur();
    await expect(launcher).not.toHaveClass(/visible/);

    expect(errors).toEqual({ pageErrors: [], consoleErrors: [] });
  });

  test("keeps focus on #stickyMessage when closing via Escape over .footer-bottom on desktop and mobile", async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto("/index.html");

    const launcher = page.locator("#stickyMessage");
    await launcher.click();
    const dialog = page.locator("#siteAssistantDialog");
    await expect(dialog).toBeVisible();

    await page.locator(".footer-bottom").evaluate(async (el) => {
      el.scrollIntoView({ behavior: "instant" });
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r)),
      );
    });
    await expect(page.locator(".footer-bottom")).toBeInViewport();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(launcher).toBeFocused();
    await expect(launcher).toHaveClass(/visible/);
    await expect(launcher).toBeVisible();

    await launcher.blur();
    await expect(launcher).not.toHaveClass(/visible/);

    await page.setViewportSize({ width: 375, height: 812 });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await expect(launcher).toHaveClass(/visible/);
    await launcher.click();
    await expect(dialog).toBeVisible();

    await page.locator(".footer-bottom").evaluate(async (el) => {
      el.scrollIntoView({ behavior: "instant" });
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r)),
      );
    });
    await expect(page.locator(".footer-bottom")).toBeInViewport();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(launcher).toBeFocused();
    await expect(launcher).toHaveClass(/visible/);
    await expect(launcher).toBeVisible();

    await launcher.blur();
    await expect(launcher).not.toHaveClass(/visible/);

    expect(errors).toEqual({ pageErrors: [], consoleErrors: [] });
  });

  test("closes only the mobile nav drawer on Escape when both nav and assistant drawers are open", async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/index.html");

    const launcher = page.locator("#stickyMessage");
    await launcher.click();
    const dialog = page.locator("#siteAssistantDialog");
    await expect(dialog).toBeVisible();

    const mobileToggle = page.locator(".mobile-toggle");
    const navLinks = page.locator(".nav-links");
    await mobileToggle.click();
    await expect(navLinks).toHaveClass(/open/);

    await page.keyboard.press("Escape");
    await expect(navLinks).not.toHaveClass(/open/);
    await expect(mobileToggle).toBeFocused();
    await expect(dialog).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(launcher).toBeFocused();

    expect(errors).toEqual({ pageErrors: [], consoleErrors: [] });
  });

  test("passes axe-core WCAG 2.1 AA scan across home, topic, form, validation error, and success views", async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.route("**/api/chat-lead", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, submissionId: "axe-1" }),
      }),
    );
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/index.html");

    await page.locator("#stickyMessage").click();
    await expect(page.locator("#assistantHomeView")).toBeVisible();

    const scanViolations = async () => {
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      return violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => n.target.join(" ")),
      }));
    };

    expect(await scanViolations()).toEqual([]);

    await page
      .locator('#assistantTopicList button[data-topic-id="planning"]')
      .click();
    await expect(page.locator("#assistantTopicView")).toBeVisible();
    expect(await scanViolations()).toEqual([]);

    await page.locator("#assistantTopicActions button").click();
    await expect(page.locator("#assistantFormView")).toBeVisible();
    expect(await scanViolations()).toEqual([]);

    await page.locator("#assistantSubmitBtn").click();
    await expect(page.locator("#assistantFirstNameError")).toBeVisible();
    expect(await scanViolations()).toEqual([]);

    await page.locator("#assistantFirstName").fill("Morgan");
    await page.locator("#assistantLastName").fill("Patel");
    await page.locator("#assistantEmail").fill("morgan@example.com");
    await page.locator("#assistantMessage").fill("Accessibility scan note.");
    await page.locator("#assistantSubmitBtn").click();

    await expect(page.locator("#assistantSuccessView")).toBeVisible();
    expect(await scanViolations()).toEqual([]);

    expect(errors).toEqual({ pageErrors: [], consoleErrors: [] });
  });
});
