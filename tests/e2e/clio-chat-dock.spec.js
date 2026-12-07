import { test, expect } from "./fixtures.js";

// The Clio Grow embed pins its chat iframe to the bottom-right corner, the
// same corner as the sticky booking dock, and the iframe takes pointer
// events. They used to be stacked one above the other, which still put the
// chat avatar over the hero button and the price list on phones. Now each
// owns the corner at different widths: the chat above 768px, the dock at
// 768px and below. The stub reproduces Clio's inline styles.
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

const scrollByY = (page, dy) =>
  page.evaluate(async (d) => {
    window.scrollBy({ top: d, behavior: "instant" });
    await new Promise((r) =>
      requestAnimationFrame(() => requestAnimationFrame(r)),
    );
  }, dy);

test.beforeEach(async ({ page }) => {
  await page.route("https://grow.clio.com/chat/grow-embed.js", (route) =>
    route.fulfill({ contentType: "application/javascript", body: STUB_EMBED }),
  );
  await page.route("https://lehr-law.cliogrow.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<html></html>" }),
  );
});

test("on desktop the chat has the corner and the dock stays hidden", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/index.html");
  await scrollByY(page, 1400);

  await expect(page.locator('iframe[src*="cliogrow.com/chat"]')).toHaveCount(1);
  await expect(page.locator(".sticky-dock")).toBeHidden();
  await expect(page.locator("#stickyCta")).toBeHidden();
});

test("on a phone the dock has the corner and there is no chat to cover it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/index.html");
  // Past the fold, then a short scroll up: phones show the dock only on an
  // upward scroll.
  for (const dy of [1400, 200, -50]) await scrollByY(page, dy);

  const pill = page.locator("#stickyCta");
  await expect(pill).toBeVisible();
  await expect(page.locator('iframe[src*="cliogrow.com/chat"]')).toHaveCount(0);

  // Clicks on the pill reach the pill.
  const box = await pill.boundingBox();
  const hit = await page.evaluate(
    ([x, y]) => !!document.elementFromPoint(x, y)?.closest("#stickyCta"),
    [box.x + box.width - 12, box.y + box.height / 2],
  );
  expect(hit).toBe(true);
});
