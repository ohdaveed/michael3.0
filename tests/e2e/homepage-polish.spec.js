import { test, expect } from "./fixtures.js";

// Homepage polish: slider hit area, tablet hero layout, phone hero button,
// calculator card padding.
test.beforeEach(async ({ page }) => {
  await page.context().route(/form\.jotform\.com/, (route) => route.abort());
});

const box = (page, selector) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });

test("the probate slider is a 44px touch target on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/index.html");
  const slider = await box(page, "#estateValueSlider");
  expect(slider.height).toBeGreaterThanOrEqual(44);
});

test("at 768px the portrait sits beside the hero text", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/index.html");
  const text = await box(page, ".hero-content");
  const portrait = await box(page, ".hero-portrait");
  expect(portrait.x).toBeGreaterThan(text.x + text.width - 1);
  expect(portrait.y).toBeLessThan(text.y + 100);
});

test("on a phone the portrait follows the trust bar, not the hero text", async ({
  page,
}) => {
  // Michael's decision (2026-12-19, #102): the trust bar comes first on
  // phones. Only one portrait is ever visible, and both use the same files.
  await page.setViewportSize({ width: 390, height: 844 });
  // Without this the hero text is measured mid-slide, up to 30px too low.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/index.html");
  await expect(page.locator(".hero-portrait")).toBeHidden();
  await expect(page.locator(".trust-portrait")).toBeVisible();
  const items = await box(page, ".trust-items");
  const portrait = await box(page, ".trust-portrait");
  expect(portrait.y).toBeGreaterThan(items.y + items.height);
  // The bar starts on the first screen, with the phone link's tap area
  // still clear of it.
  const bar = await box(page, ".trust-bar");
  expect(bar.y).toBeLessThan(844);
  const phone = await box(page, ".hero-phone-line a");
  expect(bar.y).toBeGreaterThanOrEqual(phone.y + phone.height);
  const srcset = (sel) =>
    page
      .locator(sel)
      .getAttribute("srcset")
      .then((s) => s.replace(/\s+/g, " "));
  expect(await srcset(".trust-portrait-photo")).toBe(
    await srcset(".hero-photo"),
  );
});

test("off phones only the hero portrait shows", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/index.html");
  await expect(page.locator(".hero-portrait")).toBeVisible();
  await expect(page.locator(".trust-portrait")).toBeHidden();
});

test("on a phone the hero button is full width", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/index.html");
  const content = await box(page, ".hero-content");
  const widths = await page
    .locator(".hero-btns > a")
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
  expect(widths).toHaveLength(1);
  for (const w of widths) expect(Math.round(w)).toBe(Math.round(content.width));
});

test("on a phone the calculator card has the pricing cards' padding", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/index.html");
  const pad = (sel) =>
    page
      .locator(sel)
      .first()
      .evaluate((el) => getComputedStyle(el).padding);
  expect(await pad(".pricing-calculator")).toBe(await pad(".pricing-card"));
});

test("on a phone each price stays on its service's first line, flush right", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/index.html");
  const rows = await page.locator(".pricing-item").evaluateAll((items) =>
    items.map((item) => {
      const [name, value] = item.children;
      return {
        topGap: Math.abs(
          name.getBoundingClientRect().top - value.getBoundingClientRect().top,
        ),
        rightGap: Math.round(
          item.getBoundingClientRect().right -
            value.getBoundingClientRect().right,
        ),
      };
    }),
  );
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    expect(row.topGap).toBeLessThan(6);
    expect(row.rightGap).toBe(0);
  }
});

test("at 768px the trust bar lines up with the content edge", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/index.html");
  const offset = await page.evaluate(() => {
    const container = document.querySelector(".trust-bar .container");
    const edge =
      container.getBoundingClientRect().x +
      parseFloat(getComputedStyle(container).paddingLeft);
    return Math.round(
      document.querySelector(".trust-item").getBoundingClientRect().x - edge,
    );
  });
  expect(offset).toBe(0);
});

// Unslop treatment, 2026-12-04: fewer generated tells on the homepage.

test("labels and the trust bar read in sentence case, not spaced capitals", async ({
  page,
}) => {
  await page.goto("/index.html");
  for (const sel of [
    ".trust-item",
    ".calc-input-group label",
    ".calc-slider-label",
  ]) {
    const transform = await page
      .locator(sel)
      .first()
      .evaluate((el) => getComputedStyle(el).textTransform);
    expect(transform, sel).toBe("none");
  }
  await expect(page.locator(".trust-item").first()).toHaveText(
    "Work directly with Michael",
  );
});

test("case cards don't react to hover, since only their link is clickable", async ({
  page,
}) => {
  await page.goto("/index.html");
  const card = page.locator(".result-card").first();
  await card.scrollIntoViewIfNeeded();
  const look = () =>
    card.evaluate((el) => {
      const s = getComputedStyle(el);
      return [s.backgroundColor, s.borderColor];
    });
  // With transitions off, any hover style shows the moment the pointer lands.
  await page.addStyleTag({ content: "* { transition: none !important; }" });
  const before = await look();
  await card.hover({ position: { x: 20, y: 20 } });
  expect(await look()).toEqual(before);
});

test("the package card has no ribbon repeating its title", async ({ page }) => {
  await page.goto("/index.html");
  await expect(page.locator(".pricing-badge")).toHaveCount(0);
});

// Gold italic accent kept for the opening and closing headings only.
test("only the hero and closing headings carry the gold italic accent", async ({
  page,
}) => {
  await page.goto("/index.html");
  const accented = await page.locator("main h1, main h2").evaluateAll((hs) =>
    hs
      .filter((h) => h.querySelector("em"))
      .map((h) => {
        const sec = h.closest("section");
        return sec.id || sec.classList[0];
      }),
  );
  expect(accented).toEqual(["hero", "request"]);
});

test("every case card leads with a figure, and their links line up", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/index.html");
  const stats = await page.locator(".result-stat").allTextContents();
  for (const s of stats) expect(s.trim(), s).toMatch(/\d/);
  await expect(page.locator(".result-stat").nth(1)).toHaveText("4 people");
  const tops = await page
    .locator(".result-card .btn-text")
    .evaluateAll((as) =>
      as.map((a) => Math.round(a.getBoundingClientRect().top)),
    );
  expect(new Set(tops).size).toBe(1);
});

test("the hero note matches the CTA, which opens the request form", async ({
  page,
}) => {
  await page.goto("/index.html");
  await expect(page.locator(".hero-btns .btn-primary")).toHaveAttribute(
    "href",
    "contact.html#message",
  );
  await expect(page.locator(".hero-consult-note")).not.toContainText(
    /new tab|calendar/,
  );
});

test("the hero portrait's fallback src has the 3:4 shape it declares", async ({
  page,
}) => {
  await page.goto("/index.html");
  const img = page.locator(".hero-photo");
  await expect(img).toHaveAttribute(
    "src",
    // Vite content-hashes it in the production build.
    /michael-lehr-1200(-[\w-]+)?\.webp$/,
  );
  const ratio = await img.evaluate(async (el) => {
    const probe = new Image();
    probe.src = el.getAttribute("src");
    await probe.decode();
    return probe.naturalWidth / probe.naturalHeight;
  });
  expect(ratio).toBeCloseTo(1200 / 1600, 3);
});

test("the hero portrait loads a file sized for its rendered width", async ({
  browser,
}) => {
  // sizes must follow the portrait's CSS max-width (240 px on phones, 420 px
  // on desktop); when it overstated the phone width, phones fetched the
  // 600 px file for a 240 px slot (#245).
  for (const [width, deviceScaleFactor] of [
    [375, 2],
    [1300, 1],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height: 800 },
      deviceScaleFactor,
    });
    await page.goto("/index.html");
    const img = page.locator(".hero-photo");
    await expect(img).toHaveJSProperty("complete", true);
    expect(await img.evaluate((el) => el.currentSrc)).toMatch(
      /michael-lehr-480(-[\w-]+)?\.webp$/,
    );
    await page.close();
  }
});

test("the hero preload asks for the same files as the portrait", async ({
  page,
}) => {
  await page.goto("/index.html");
  const img = page.locator(".hero-photo");
  const preload = page.locator('link[rel="preload"][as="image"]');
  const squash = (s) => s.replace(/\s+/g, " ").trim();
  expect(squash(await preload.getAttribute("imagesrcset"))).toBe(
    squash(await img.getAttribute("srcset")),
  );
  await expect(preload).toHaveAttribute(
    "imagesizes",
    await img.getAttribute("sizes"),
  );
});

test("the page closes with one consultation request, after the parent note", async ({
  page,
}) => {
  await page.goto("/index.html");
  const closing = page.locator("main > section").last();
  await expect(closing).toHaveId("request");
  const request = closing.locator("a[data-cta='request-consult']");
  await expect(request).toHaveCount(1);
  await expect(request).toHaveAttribute("href", "contact.html#message");
  await expect(request).toHaveText("Request a complimentary consultation →");
});

test("the closing section gives non-consultation visitors Michael's email", async ({
  page,
}) => {
  await page.goto("/index.html");
  const email = page.locator("#request .cta-alt-contact a");
  await expect(email).toHaveCount(1);
  await expect(email).toHaveAttribute("href", "mailto:michael@lehr-law.com");
  await expect(email).toHaveAttribute("data-cta", "email");
});

test("the calculator offers one request button, not a second message link", async ({
  page,
}) => {
  await page.goto("/index.html");
  const calc = page.locator("#calcCta").locator("..");
  await expect(calc.locator('a[href*="contact.html"]')).toHaveCount(1);
});

test("the What Do You Need cards link to all four practice guides and keep CTAs aligned", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/index.html");

  const needs = page.locator("#needs");
  for (const href of [
    "living-trusts.html",
    "estate-planning.html",
    "trust-administration.html",
    "probate.html",
  ]) {
    const link = needs.locator(`.needs-guide a[href="${href}"]`);
    await expect(link).toBeVisible();
    expect((await request.get(`/${href}`)).status(), href).toBe(200);
  }

  const bottoms = await needs
    .locator(".doc-card .btn-text")
    .evaluateAll((as) =>
      as.map((a) => Math.round(a.getBoundingClientRect().bottom)),
    );
  expect(new Set(bottoms).size).toBe(1);

  await page.setViewportSize({ width: 375, height: 812 });
  const heights = await needs
    .locator(".needs-guide a, .doc-card .btn-text")
    .evaluateAll((els) =>
      els.map((el) => Math.round(el.getBoundingClientRect().height)),
    );
  for (const h of heights) {
    expect(h).toBeGreaterThanOrEqual(44);
  }
});

test("on desktop the trust bar runs as one row across the band", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/index.html");
  const tops = await page
    .locator(".trust-item")
    .evaluateAll((els) =>
      els.map((e) => Math.round(e.getBoundingClientRect().top)),
    );
  expect(tops).toHaveLength(4);
  // One row: the items start within a line-height of each other.
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(20);
});

test("each single-document price sits on its own line on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/index.html");
  const items = page.locator("#needs .needs-price-list").first().locator("li");
  await expect(items).toHaveText([
    /^Directive \$\d/,
    /^Power of Attorney \$\d/,
    /^Will \$\d/,
  ]);
  const tops = await items.evaluateAll((els) =>
    els.map((e) => Math.round(e.getBoundingClientRect().top)),
  );
  expect(tops[1]).toBeGreaterThan(tops[0]);
  expect(tops[2]).toBeGreaterThan(tops[1]);
});
