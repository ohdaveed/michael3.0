import { test, expect } from "./fixtures.js";

for (const path of ["/index.html", "/contact.html"]) {
  test(`loads Clio Grow website chat embed on ${path}`, async ({ page }) => {
    await page.route("https://grow.clio.com/chat/grow-embed.js", (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: "window.GrowChatbot = { init(config) { window.__growChatConfig = config; } };",
      }),
    );

    await page.goto(path);

    const script = page.locator(
      'head script[src="https://grow.clio.com/chat/grow-embed.js"]',
    );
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
  });
}
