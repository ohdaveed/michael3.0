import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./fixtures.js";
import {
  TRUST_PACKAGE_PRICE_DISPLAY,
  TRUST_PACKAGE_COUPLE_PRICE_DISPLAY,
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

function trackErrors(page, { allowChatLeadNetworkError = false } = {}) {
  const pageErrors = [];
  const consoleErrors = [];

  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const url = msg.location()?.url || "";
    if (BLOCKED_THIRD_PARTY_HOST.test(url)) return;
    if (allowChatLeadNetworkError && url.includes("/api/chat-lead")) return;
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

    await page.locator("#assistantTopicBackBtn").click();
    await page
      .locator('#assistantTopicList button[data-topic-id="fees"]')
      .click();
    await expect(
      page.locator(
        '#assistantTopicLinks a[href="services.html#which-service"]',
      ),
    ).toBeVisible();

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
        (window.dataLayer || []).map((entry) => Array.from(entry)),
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

    expect(errors).toEqual({ pageErrors: [], consoleErrors: [] });
  });

  test("preserves form inputs, re-enables submit, and shows fallback alert links on 502 error", async ({
    page,
  }) => {
    const errors = trackErrors(page, { allowChatLeadNetworkError: true });
    await mockTally(page);
    await page.route("**/api/chat-lead", (route) =>
      route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, error: "Upstream unavailable" }),
      }),
    );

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

    const alert = page.locator("#assistantFormAlert");
    await expect(alert).toBeVisible();
    await expect(alert).toHaveAttribute("role", "alert");
    await expect(submitBtn).toBeEnabled();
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
    await expect(submitBtn).toBeEnabled();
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

  test("fits mobile 375x812 without overflow, keeps buttons >= 44px, ignores scroll, and closes on Escape with focus restored", async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/index.html");

    const launcher = page.locator("#stickyMessage");
    await expect(launcher).toBeVisible();
    await launcher.click();

    const dialog = page.locator("#siteAssistantDialog");
    await expect(dialog).toBeVisible();

    const fitsViewport = () =>
      page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      );

    expect(await fitsViewport()).toBe(true);
    expect(await collectShortVisibleButtons(dialog)).toEqual([]);

    await page
      .locator('#assistantTopicList button[data-topic-id="planning"]')
      .click();
    await expect(page.locator("#assistantTopicView")).toBeVisible();
    expect(await fitsViewport()).toBe(true);
    expect(await collectShortVisibleButtons(dialog)).toEqual([]);

    await page.locator("#assistantTopicActions button").click();
    await expect(page.locator("#assistantFormView")).toBeVisible();
    expect(await fitsViewport()).toBe(true);
    expect(await collectShortVisibleButtons(dialog)).toEqual([]);

    await page.evaluate(async () => {
      window.scrollBy({ top: 400, behavior: "instant" });
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r)),
      );
    });
    await expect(dialog).toBeVisible();

    await page.evaluate(async () => {
      window.scrollBy({ top: -100, behavior: "instant" });
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r)),
      );
    });
    await expect(dialog).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(launcher).toBeFocused();
    await expect(launcher).toHaveAttribute("aria-expanded", "false");

    expect(errors).toEqual({ pageErrors: [], consoleErrors: [] });
  });

  test("passes axe-core WCAG 2.1 AA scan with drawer open in home, topic, and form views", async ({
    page,
  }) => {
    const errors = trackErrors(page);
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

    expect(errors).toEqual({ pageErrors: [], consoleErrors: [] });
  });
});
