import { test, expect } from "./fixtures.js";

// The Clio Grow embed pins its chat iframe to the bottom-right corner
// (bottom: 20px on desktop), right on top of the sticky booking dock. The
// iframe takes pointer events, so without an offset the "Book a
// consultation" pill cannot be clicked. The stub reproduces Clio's inline
// styles so the test fails if the offset in sticky-cta.css is lost.
const STUB_EMBED = `
  window.GrowChatbot = {
    init() {
      const f = document.createElement("iframe");
      f.src = "https://lehr-law.cliogrow.com/chat";
      f.setAttribute(
        "style",
        "display: block; z-index: 999999999; border: 0; position: fixed; inset: auto 20px 20px auto; width: 140px; height: 140px;",
      );
      document.body.appendChild(f);
    },
  };
`;

for (const viewport of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone", width: 390, height: 844 },
]) {
  test(`chat avatar sits above the booking dock on ${viewport.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.route("https://grow.clio.com/chat/grow-embed.js", (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: STUB_EMBED,
      }),
    );
    await page.route("https://lehr-law.cliogrow.com/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "<html></html>" }),
    );

    await page.goto("/index.html");
    const chat = page.locator('iframe[src*="cliogrow.com/chat"]');
    await expect(chat).toHaveCount(1);

    // Past the fold, then a short scroll up: phones show the dock only on
    // an upward scroll; desktop shows it either way.
    for (const dy of [1400, 200, -50]) {
      await page.evaluate(async (d) => {
        window.scrollBy({ top: d, behavior: "instant" });
        await new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        );
      }, dy);
    }
    const pill = page.locator("#stickyCta");
    await expect(pill).toHaveClass(/visible/);

    const pillBox = await pill.boundingBox();
    const chatBox = await chat.boundingBox();
    expect(chatBox.y + chatBox.height).toBeLessThanOrEqual(pillBox.y);

    // Clicks on the pill reach the pill, not the chat iframe.
    const hit = await page.evaluate(
      ([x, y]) => !!document.elementFromPoint(x, y)?.closest("#stickyCta"),
      [pillBox.x + pillBox.width - 12, pillBox.y + pillBox.height / 2],
    );
    expect(hit).toBe(true);
  });
}
