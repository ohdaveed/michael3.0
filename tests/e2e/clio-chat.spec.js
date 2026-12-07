import { test, expect } from "./fixtures.js";

const EMBED = "https://grow.clio.com/chat/grow-embed.js";

const stubEmbed = (page) =>
  page.route(EMBED, (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: "window.GrowChatbot = { init(config) { window.__growChatConfig = config; } };",
    }),
  );

// Scroll instantly and let the page's scroll handlers run.
const scrollToY = (page, y) =>
  page.evaluate(async (top) => {
    window.scrollTo({ top, behavior: "instant" });
    await new Promise((r) =>
      requestAnimationFrame(() => requestAnimationFrame(r)),
    );
  }, y);

for (const path of ["/index.html", "/contact.html"]) {
  test(`loads Clio Grow website chat embed on ${path} once past the first screen`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await stubEmbed(page);
    await page.goto(path);

    const script = page.locator(`head script[src="${EMBED}"]`);
    // Not over the hero: nothing loads until the visitor scrolls.
    await expect(script).toHaveCount(0);

    await scrollToY(page, 900);
    await expect(script).toHaveCount(1);
    const attrs = await script.evaluate((el) => ({
      async: el.async,
      type: el.type,
      crossOrigin: el.crossOrigin,
    }));
    expect(attrs).toEqual({
      async: true,
      type: "text/javascript",
      crossOrigin: "anonymous",
    });

    await expect
      .poll(() => page.evaluate(() => window.__growChatConfig))
      .toEqual({ growSubdomain: "https://lehr-law.cliogrow.com/" });

    // Scrolling on doesn't add a second copy.
    await scrollToY(page, 1800);
    await expect(script).toHaveCount(1);
  });
}

test("loads the chat straight away on a page opened already scrolled down", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await stubEmbed(page);
  await page.goto("/index.html#book");
  await expect(page.locator(`head script[src="${EMBED}"]`)).toHaveCount(1);
});

test("does not load the chat on a phone, where the dock's message button stands in", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let requested = false;
  await page.route(EMBED, (route) => {
    requested = true;
    return route.abort();
  });
  await page.goto("/index.html");
  await scrollToY(page, 2000);
  await expect(page.locator(`head script[src="${EMBED}"]`)).toHaveCount(0);
  expect(requested).toBe(false);
  await expect(page.locator("#stickyMessage")).toHaveCount(1);
});
