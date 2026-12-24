import { test, expect } from "./fixtures.js";

test.beforeEach(async ({ page }) => {
  await page.context().route(/form\.jotform\.com/, (route) => route.abort());
});

const animationName = (locator) =>
  locator.evaluate((el) => getComputedStyle(el).animationName);

test("a ticked checklist box shows its tick and the count re-rises", async ({
  page,
}) => {
  await page.goto("/services.html");
  const label = page.locator("#fundingProgressLabel");
  await expect(label).not.toHaveClass(/--updated/);

  const homeBox = page.locator('[data-funding-id="home"]');
  const clip = () =>
    homeBox.evaluate((el) => getComputedStyle(el, "::before").clipPath);
  expect(await clip()).toBe("inset(0px 100% 0px 0px)");
  await homeBox.check();
  await expect.poll(clip).toBe("inset(0px)");
  expect(await animationName(label)).toBe("microRise");
});

test("a refused calculator value shakes the field each time", async ({
  page,
}) => {
  await page.goto("/index.html");
  const wrapper = page.locator(".calc-input-wrapper");
  await wrapper.evaluate((el) => {
    window.shakes = 0;
    el.addEventListener("animationstart", (e) => {
      if (e.animationName === "microShake") window.shakes += 1;
    });
  });
  await page.locator("#estateValueInput").fill("-5");
  await page.locator("#calcGoBtn").click();
  await expect.poll(() => page.evaluate(() => window.shakes)).toBe(1);
  await page.locator("#calcGoBtn").click();
  await expect.poll(() => page.evaluate(() => window.shakes)).toBe(2);
});

test("clearing the FAQ search empties it and leaves no copy behind", async ({
  page,
}) => {
  await page.goto("/faq.html");
  const input = page.locator("#faqSearchInput");
  await input.fill("probate");
  await page.locator("#faqSearchClear").click();
  await expect(input).toHaveValue("");
  await expect(input).toBeFocused();
  await expect(page.locator(".faq-search-ghost")).toHaveCount(0);
  await expect(input).not.toHaveClass(/is-clearing/);
});

test("wrapping the arrows does not change any button's size or text", async ({
  page,
}) => {
  const read = () =>
    page
      .locator("a, button")
      .filter({ hasText: /→\s*$/ })
      .evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return [
            el.textContent.replace(/\s+/g, " ").trim(),
            Math.round(r.width),
            Math.round(r.height),
          ];
        }),
      );
  for (const path of ["/index.html", "/services.html", "/results.html"]) {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator(".link-arrow")).toHaveCount(0);
    const plain = await read();

    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator(".link-arrow").first()).toBeAttached();
    expect(await read(), path).toEqual(plain);
  }
});

test("reduced motion turns the new animations off", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/thank-you.html");
  const check = page.locator(".success-check--hero circle");
  await expect(check).toBeVisible();
  expect(await animationName(check)).toBe("none");

  await page.goto("/index.html");
  await page.locator("#estateValueInput").fill("-5");
  await page.locator("#calcGoBtn").click();
  await expect(page.locator("#calcError")).toBeVisible();
  expect(await animationName(page.locator(".calc-input-wrapper"))).toBe("none");

  await page.goto("/faq.html");
  await page.locator("#faqSearchInput").fill("probate");
  await page.locator("#faqSearchClear").click();
  await expect(page.locator(".faq-search-ghost")).toHaveCount(0);
});
