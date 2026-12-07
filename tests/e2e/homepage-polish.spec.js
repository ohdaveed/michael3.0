import { test, expect } from "./fixtures.js";

// Homepage polish: slider hit area, keyboard focus on the booking calendar,
// tablet hero layout, phone hero buttons, calculator card padding.
test.beforeEach(async ({ page }) => {
  await page
    .context()
    .route(/calendly\.com|tally\.so/, (route) => route.abort());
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

test("tabbing into the booking calendar rings its card; clicking does not", async ({
  page,
}) => {
  await page.goto("/index.html");
  const card = page.locator(".booking-card");

  await page.locator("#bookingFrame").scrollIntoViewIfNeeded();
  const framed = await box(page, "#bookingFrame");
  await page.mouse.click(framed.x + framed.width / 2, framed.y + 300);
  await expect(card).not.toHaveClass(/is-keyboard-focus/);

  await page.locator("#bookingFallback").focus();
  await page.keyboard.press("Tab");
  await expect(card).toHaveClass(/is-keyboard-focus/);

  await page.locator("#bookingFallback").focus();
  await expect(card).not.toHaveClass(/is-keyboard-focus/);
});

test("at 768px the portrait sits beside the hero text", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/index.html");
  const text = await box(page, ".hero-content");
  const portrait = await box(page, ".hero-portrait");
  expect(portrait.x).toBeGreaterThan(text.x + text.width - 1);
  expect(portrait.y).toBeLessThan(text.y + 100);
});

test("on a phone both hero buttons are full width", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/index.html");
  const content = await box(page, ".hero-content");
  const widths = await page
    .locator(".hero-btns > a")
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
  expect(widths).toHaveLength(2);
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

test("the calendar placeholder says it is loading, not that it failed", async ({
  page,
}) => {
  await page.goto("/index.html");
  const note = page.locator(".booking-placeholder");
  await expect(note).toContainText("Loading Michael's calendar");
  await expect(note).not.toContainText("didn't load");
});

test("on a phone the booking heading keeps the consultation length on one line", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/index.html");
  const lines = await page.locator("#book h2 em").evaluate((em) => {
    const text =
      em.firstChild.nodeType === 3
        ? em.firstChild
        : em.querySelector(".nowrap").firstChild;
    const i = text.textContent.indexOf("-Minute");
    const range = document.createRange();
    range.setStart(text, 0);
    range.setEnd(text, i + "-Minute".length);
    return new Set([...range.getClientRects()].map((r) => Math.round(r.top)))
      .size;
  });
  expect(lines).toBe(1);
});

// Gold italic accent kept for the opening and closing headings only.
test("only the hero and booking headings carry the gold italic accent", async ({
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
  expect(accented).toEqual(["hero", "book"]);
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

test("the hero note matches the CTA, which jumps to #book on this page", async ({
  page,
}) => {
  await page.goto("/index.html");
  await expect(page.locator(".hero-btns .btn-primary")).toHaveAttribute(
    "href",
    "#book",
  );
  await expect(page.locator(".hero-consult-note")).not.toContainText("new tab");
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

// 2026-12-06 design review: the portrait sat flush left on phones, leaving
// a dead gutter on the right of the hero.
test("on a phone the hero portrait is centred", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/index.html");
  const portrait = await box(page, ".hero-portrait");
  const centre = portrait.x + portrait.width / 2;
  expect(Math.abs(centre - 375 / 2)).toBeLessThanOrEqual(2);
});

// A jump straight to a section (anchor link, fast scroll) used to show an
// empty band for over a second while every element faded up in turn.
test("a jump to a mid-page section shows its content within half a second", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/index.html");
  await page.locator("#pricing").evaluate((el) => {
    el.scrollIntoView({ behavior: "instant" });
  });
  // Everything on screen settles within 500ms of the jump.
  await expect(async () => {
    const opacities = await page
      .locator("#pricing .animate")
      .evaluateAll((els) =>
        els
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.top < innerHeight && r.bottom > 0;
          })
          .map((el) => Number(getComputedStyle(el).opacity)),
      );
    expect(opacities.length).toBeGreaterThan(0);
    for (const o of opacities) expect(o).toBeGreaterThan(0.95);
  }).toPass({ timeout: 500, intervals: [50] });
});

test("no custom cursor follows the pointer", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/index.html");
  await page.mouse.move(300, 300);
  await page.mouse.move(400, 350);
  await expect(page.locator(".custom-cursor")).toHaveCount(0);
});

// The figures are composites, so the heading doesn't call them cases.
test("the results highlights call the composites scenarios", async ({
  page,
}) => {
  await page.goto("/index.html");
  const heading = page.locator(".results-highlights h2");
  await expect(heading).toHaveText("Three Scenarios, in Numbers");
  await expect(page.locator(".results-highlights")).toContainText(
    "Composite examples",
  );
});
