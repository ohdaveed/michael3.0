// Regression checks for the inner-page UI review fixes.
import { test, expect } from "./fixtures.js";

// The Jotform frame is third-party and can hold the load event
// open past the test timeout; nothing here depends on them.
test.beforeEach(async ({ page }) => {
  await page.context().route(/form\.jotform\.com/, (route) => route.abort());
});

const DEFAULT_LINK_COLORS = ["rgb(0, 0, 238)", "rgb(85, 26, 139)"];

for (const page of [
  "contact",
  "process",
  "what-to-expect",
  "estate-planning",
  "living-trusts",
  "advance-health-care-directive",
  "probate",
  "trust-administration",
  "bay-area-virtual",
  "about",
  "booking-confirmed",
]) {
  test(`${page}: no link falls back to the browser's default blue`, async ({
    page: p,
  }) => {
    await p.goto(`/${page}.html`);
    const unstyled = await p
      .locator("a")
      .evaluateAll(
        (links, defaults) =>
          links
            .filter((a) => defaults.includes(getComputedStyle(a).color))
            .map((a) => a.textContent.trim()),
        DEFAULT_LINK_COLORS,
      );
    expect(unstyled).toEqual([]);
  });
}

test("FAQ clear button is hidden until there is a query, and 44px square", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/faq.html");
  const clear = page.locator(".faq-search-clear");
  const input = page.locator(".faq-search-wrapper input");
  await expect(clear).toBeHidden();
  // faq.js loads Fuse as a module, so retry until its input listener is live.
  await expect(async () => {
    await input.fill("");
    await input.pressSequentially("probate");
    await expect(clear).toBeVisible({ timeout: 500 });
  }).toPass();
  const box = await clear.boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  await clear.click();
  await expect(page.locator(".faq-search-wrapper input")).toHaveValue("");
  await expect(clear).toBeHidden();
});

test("on a phone, document and process cards use the compact padding", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const pad = (sel) =>
    page
      .locator(sel)
      .first()
      .evaluate((el) => getComputedStyle(el).padding);
  await page.goto("/services.html");
  expect(await pad(".doc-card")).toBe("32px 24px");
  await page.goto("/process.html");
  expect(await pad(".process-step")).toBe("32px 24px");
});

test("Process hero tour button is secondary, not the gold booking style", async ({
  page,
}) => {
  await page.goto("/process.html");
  await expect(page.locator("#start-tour-btn")).toHaveClass(
    /\bbtn-secondary\b/,
  );
  await expect(page.locator("#start-tour-btn")).not.toHaveClass(
    /\bbtn-primary\b/,
  );
});

test("on a phone the CTA banner button is full width", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/services.html");
  const actions = page.locator(".cta-banner .cta-actions").last();
  const rowWidth = await actions.evaluate((el) =>
    Math.round(el.getBoundingClientRect().width),
  );
  const widths = await actions
    .locator("> a")
    .evaluateAll((as) =>
      as.map((a) => Math.round(a.getBoundingClientRect().width)),
    );
  expect(widths).toEqual([rowWidth]);
});

// Results and FAQ review fixes.

test("FAQ keyboard focus ring is drawn inside the clipped card", async ({
  page,
}) => {
  await page.goto("/faq.html");
  const second = page.locator(".faq-question").nth(1);
  await second.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(second).toBeFocused();
  const ring = await second.evaluate((el) => {
    const s = getComputedStyle(el);
    return {
      style: s.outlineStyle,
      offset: parseFloat(s.outlineOffset),
      width: parseFloat(s.outlineWidth),
    };
  });
  expect(ring.style).toBe("solid");
  // Fully inside the button, so .faq-item's overflow: hidden cannot clip it.
  expect(ring.offset + ring.width).toBeLessThanOrEqual(0);
});

test("FAQ closes with one call to action, not two", async ({ page }) => {
  await page.goto("/faq.html");
  await expect(page.locator(".faq-cta")).toHaveCount(0);
  await expect(page.locator(".cta-banner")).toHaveCount(1);
});

test("FAQ answers Medi-Cal, in the page and in the FAQPage schema", async ({
  page,
}) => {
  await page.goto("/faq.html");
  const question = "Can my estate plan help with long-term care and Medi-Cal?";
  await expect(
    page.locator(".faq-question", { hasText: question }),
  ).toHaveCount(1);
  const names = await page.evaluate(() =>
    [...document.querySelectorAll('script[type="application/ld+json"]')]
      .map((s) => JSON.parse(s.textContent))
      .filter((s) => s["@type"] === "FAQPage")
      .flatMap((s) => s.mainEntity.map((q) => q.name)),
  );
  expect(names).toContain(question);
  expect(names).toHaveLength(await page.locator(".faq-item").count());
});

test("an FAQ #link opens that answer below the fixed nav", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/faq.html#medi-cal");
  const button = page.locator("#medi-cal .faq-question");
  await expect(button).toHaveAttribute("aria-expanded", "true");
  const navBottom = await page
    .locator("#nav")
    .evaluate((el) => el.getBoundingClientRect().bottom);
  const top = await page
    .locator("#medi-cal")
    .evaluate((el) => el.getBoundingClientRect().top);
  expect(top).toBeGreaterThanOrEqual(navBottom);

  await page.evaluate(() => {
    window.location.hash = "probate-timeline";
  });
  await expect(page.locator("#probate-timeline .faq-question")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(button).toHaveAttribute("aria-expanded", "false");
});

test("Results closes with the CTA banner, a consultation request first", async ({
  page,
}) => {
  await page.goto("/results.html");
  await expect(page.locator(".next-steps")).toHaveCount(0);
  const actions = page.locator(".cta-banner .cta-actions > a");
  await expect(actions.first()).toHaveClass(/\bbtn-primary\b/);
  await expect(actions.first()).toHaveAttribute("data-cta", "request-consult");
});

test("Results sub-nav jumps land on their target", async ({ page }) => {
  await page.goto("/results.html");
  for (const id of ["case-02", "next-steps-heading"]) {
    await page.locator(`.section-subnav a[href="#${id}"]`).click();
    await expect(async () => {
      const top = await page
        .locator(`#${id}`)
        .evaluate((el) => el.getBoundingClientRect().top);
      expect(top).toBeGreaterThan(0);
      expect(top).toBeLessThan(250);
    }).toPass();
  }
});

test("Results case title sits beside the outcome box on desktop, under it on a phone", async ({
  page,
}) => {
  const layout = () =>
    page.locator("#case-01").evaluate((card) => {
      const box = (s) => card.querySelector(s).getBoundingClientRect();
      const outcome = box(".case-outcome");
      const title = box("h3");
      return {
        beside: title.right <= outcome.left && title.top < outcome.bottom,
        below: title.top >= outcome.bottom,
      };
    });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/results.html");
  expect((await layout()).beside).toBe(true);
  await page.setViewportSize({ width: 375, height: 812 });
  expect((await layout()).below).toBe(true);
});

// Contact review fixes.

test("the request form comes before Direct Contact on a phone and takes the wider left column on desktop", async ({
  page,
}) => {
  const boxes = () =>
    page.evaluate(() => {
      const box = (sel) => document.querySelector(sel).getBoundingClientRect();
      const form = box(".contact-form-column");
      const details = box(".contact-details-column");
      return {
        formTop: form.top,
        formLeft: form.left,
        formWidth: form.width,
        detailsTop: details.top,
        detailsLeft: details.left,
        detailsWidth: details.width,
      };
    });
  await page.emulateMedia({ reducedMotion: "reduce" });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/contact.html");
  let b = await boxes();
  expect(b.formTop).toBeLessThan(b.detailsTop);

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/contact.html");
  b = await boxes();
  expect(b.formLeft).toBeLessThan(b.detailsLeft);
  expect(Math.abs(b.formTop - b.detailsTop)).toBeLessThan(2);
  // About 60/40 of the two columns' combined width.
  const share = b.formWidth / (b.formWidth + b.detailsWidth);
  expect(share).toBeGreaterThan(0.57);
  expect(share).toBeLessThan(0.63);
});

test("the message frame fills the form column without horizontal scroll", async ({
  page,
}) => {
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/contact.html");
    const { left, right } = await page.evaluate(() => {
      const col = document
        .querySelector(".contact-form-column")
        .getBoundingClientRect();
      const frame = document
        .querySelector(".jotform-frame")
        .getBoundingClientRect();
      return {
        left: Math.round(frame.left - col.left),
        right: Math.round(col.right - frame.right),
      };
    });
    expect(left).toBe(0);
    expect(right).toBe(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  }
});

test("the office map loads only near the viewport and marks One Sansome Street", async ({
  page,
}) => {
  await page.route(/openstreetmap\.org/, (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/contact.html");
  const map = page.locator("iframe.office-map-frame");
  await expect(map).toHaveAttribute("title", /map/i);
  // Far below the fold on a phone: nothing requested yet.
  expect(await map.getAttribute("src")).toBeNull();

  await map.scrollIntoViewIfNeeded();
  await expect(map).toHaveAttribute(
    "src",
    /^https:\/\/www\.openstreetmap\.org\/export\/embed\.html\?.*marker=37\.79043%2C-122\.40117/,
  );
  const { width, height } = await map.boundingBox();
  expect(Math.round((width / height) * 3)).toBe(4);
});

// What to Expect review fixes.

test("'how to prepare' links land on the preparation section, below the nav", async ({
  page,
}) => {
  for (const path of ["/contact.html", "/process.html"]) {
    await page.goto(path);
    const links = page.locator('main a[href^="what-to-expect.html"]');
    for (const href of await links.evaluateAll((as) =>
      as.map((a) => a.getAttribute("href")),
    )) {
      expect(href, path).toBe("what-to-expect.html#prepare");
    }
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/what-to-expect.html#prepare");
  const navBottom = await page
    .locator("#nav")
    .evaluate((el) => el.getBoundingClientRect().bottom);
  await expect(async () => {
    const top = await page
      .locator("#prepare")
      .evaluate((el) => el.getBoundingClientRect().top);
    expect(top).toBeGreaterThanOrEqual(navBottom);
    expect(top).toBeLessThan(200);
  }).toPass();
});

test("What to Expect closes with the CTA banner, a consultation request first", async ({
  page,
}) => {
  await page.goto("/what-to-expect.html");
  await expect(page.locator(".next-steps")).toHaveCount(0);
  const actions = page.locator(".cta-banner .cta-actions > a");
  await expect(actions.first()).toHaveAttribute("data-cta", "request-consult");
});

test("What to Expect has a visible breadcrumb matching its schema", async ({
  page,
}) => {
  await page.goto("/what-to-expect.html");
  await expect(page.locator(".page-hero .breadcrumb-nav")).toBeVisible();
  await expect(
    page.locator('.breadcrumb-nav [aria-current="page"]'),
  ).toHaveText("What to Expect");
});

test("wrapped What to Expect headings use a heading line height", async ({
  page,
}) => {
  await page.goto("/what-to-expect.html");
  const ratio = await page
    .locator(".wte-body h2")
    .first()
    .evaluate((el) => {
      const s = getComputedStyle(el);
      return parseFloat(s.lineHeight) / parseFloat(s.fontSize);
    });
  expect(ratio).toBeLessThanOrEqual(1.3);
});

// Michael, "Website Feedback & More" (2026-04-18): "I have no expertise with
// medi-care planning, elder abuse." The site must not advertise either, or
// describe an elder law practice; incapacity planning is what he does.
test.describe("Later-life planning stays within Michael's practice", () => {
  const PAGES = [
    "/index.html",
    "/services.html",
    "/faq.html",
    "/process.html",
    "/results.html",
    "/contact.html",
    "/what-to-expect.html",
  ];

  test("no page offers elder law, Medi-Cal planning or abuse work", async ({
    page,
  }) => {
    for (const path of PAGES) {
      await page.goto(path);
      const html = await page.content();
      expect(html, path).not.toMatch(/elder law/i);
      expect(html, path).not.toMatch(/abuse prevention|financial abuse/i);
      expect(html, path).not.toMatch(/public benefits/i);
      expect(html, path).not.toMatch(/Medi-Cal eligibility review/i);
    }
  });

  // The elder law section was removed (2026-12-04); help for a parent is
  // framed around the living trust, POA and AHCD, with no elder-law link.
  test("no elder-law section, and parent planning names the core documents", async ({
    page,
  }) => {
    await page.goto("/services.html");
    await expect(page.locator("#elder-law")).toHaveCount(0);
    const callout = page.locator("#coordination .doc-callout");
    await expect(callout).toContainText("living trust");
    await expect(callout).toContainText("power of attorney");
    await expect(callout).toContainText("advance health care directive");

    await page.goto("/index.html");
    await expect(page.locator(".parent-note")).toContainText(
      "advance health care directive",
    );
    for (const path of ["/index.html", "/services.html", "/faq.html"]) {
      await page.goto(path);
      await expect(page.locator('a[href*="elder-law"]'), path).toHaveCount(0);
      await expect(page.locator('a[href*="ELDER_LAW"]'), path).toHaveCount(0);
    }
  });

  test("the Medi-Cal FAQ says it is outside the practice", async ({ page }) => {
    await page.goto("/faq.html");
    await expect(page.locator("#medi-cal .faq-answer")).toContainText(
      "Michael's practice does not include",
    );
    const answers = await page.evaluate(() =>
      [...document.querySelectorAll('script[type="application/ld+json"]')]
        .map((s) => JSON.parse(s.textContent))
        .filter((s) => s["@type"] === "FAQPage")
        .flatMap((s) => s.mainEntity.map((q) => q.acceptedAnswer.text)),
    );
    expect(
      answers.filter((a) => a.includes("Michael's practice does not include")),
    ).toHaveLength(1);
  });
});

test("probate fee examples stack cleanly on a phone without horizontal scroll", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/probate.html");
  const metrics = await page.locator(".wte-table-wrap").evaluate((wrap) => ({
    scrollWidth: wrap.scrollWidth,
    clientWidth: wrap.clientWidth,
  }));
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
  await expect(page.locator(".wte-table-total").first()).toBeVisible();
});

test("print media hides fixed chrome and expands FAQ answers", async ({
  page,
}) => {
  await page.emulateMedia({ media: "print" });
  await page.goto("/faq.html");
  await expect(page.locator("#nav")).toBeHidden();
  await expect(page.locator(".sticky-dock")).toBeHidden();
  await expect(page.locator(".faq-answer").first()).toBeVisible();
});

test("on a phone the menu button names itself and its state", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/probate.html");
  const toggle = page.locator(".mobile-toggle");
  await expect(toggle).toHaveText(/menu/i);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(toggle).toHaveText(/close/i);
});

test("on a phone the closing links and breadcrumbs have full-size tap areas", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/probate.html");
  for (const sel of [".cta-links a", ".breadcrumb-nav a"]) {
    const heights = await page
      .locator(sel)
      .evaluateAll((els) =>
        els.map((e) => Math.round(e.getBoundingClientRect().height)),
      );
    expect(heights.length, sel).toBeGreaterThan(0);
    for (const h of heights) expect(h, sel).toBeGreaterThanOrEqual(42);
  }
});
