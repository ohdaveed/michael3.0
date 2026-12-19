import { test, expect } from "./fixtures.js";
import { MEETING_OPTIONS } from "../../public/js/consultation.js";

// Homepage About: client-outcome headline and three benefits. Michael's
// credentials sit under his portrait in the hero, not at the end of About.
test.beforeEach(async ({ page }) => {
  await page.context().route(/form\.jotform\.com/, (route) => route.abort());
});

test("About leads with the client-outcome headline", async ({ page }) => {
  await page.goto("/index.html");
  await expect(page.locator("#about h2")).toHaveText(
    "Direct Counsel, Start to Finish",
  );
  await expect(page.locator("#about .about-benefits h3")).toHaveText([
    "One-on-One Guidance",
    "Plain-English Clarity",
    "Flexible Scheduling",
  ]);
});

test("About keeps all five service-page links", async ({ page }) => {
  await page.goto("/index.html");
  for (const href of [
    "estate-planning.html",
    "bay-area-virtual.html",
    "living-trusts.html",
    "trust-administration.html",
    "probate.html",
  ]) {
    await expect(page.locator(`#about a[href="${href}"]`)).toHaveCount(1);
  }
});

test("About expands the meeting-options token", async ({ page }) => {
  await page.goto("/index.html");
  const scheduling = page.locator("#about .about-benefits li").nth(2);
  await expect(scheduling).toContainText(`Meet by ${MEETING_OPTIONS}`);
  await expect(page.locator("#about")).not.toContainText("{{");
});

test("credentials sit under the hero portrait, not in About", async ({
  page,
}) => {
  await page.goto("/index.html");
  const creds = page.locator(".hero-portrait .hero-credentials");
  await expect(creds).toContainText("State Bar of California #235888");
  await expect(creds).toContainText("Member in good standing");
  await expect(creds).toContainText(
    "J.D., New College of California School of Law",
  );
  await expect(creds).not.toContainText("20+");
  await expect(
    creds.locator(
      'a[href="https://apps.calbar.ca.gov/attorney/Licensee/Detail/235888"]',
    ),
  ).toHaveCount(1);
  await expect(page.locator("#about")).not.toContainText("235888");
});

const benefitTops = (page) =>
  page
    .locator("#about .about-benefits > li")
    .evaluateAll((els) =>
      els.map((el) => Math.round(el.getBoundingClientRect().top)),
    );

test("benefits stack beside the lead on desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/index.html");
  const [a, b, c] = await benefitTops(page);
  expect(b).toBeGreaterThan(a);
  expect(c).toBeGreaterThan(b);
  const leadRight = await page
    .locator("#about .about-lead")
    .evaluate((el) => el.getBoundingClientRect().right);
  const listLeft = await page
    .locator("#about .about-benefits")
    .evaluate((el) => el.getBoundingClientRect().left);
  expect(listLeft).toBeGreaterThan(leadRight);
});

for (const width of [320, 375, 768]) {
  test(`benefits stack and nothing overflows at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/index.html");
    const [a, b, c] = await benefitTops(page);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
    const overflow = await page
      .locator("#about")
      .evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("About does not offer office meetings (consultations are remote only)", async ({
  page,
}) => {
  await page.goto("/index.html");
  await expect(page.locator("#about")).not.toContainText(/meet at his/i);
});

// On phones the hero portrait is hidden and the trust bar's copy shows
// (#102), so each width checks the copy a visitor sees.
for (const [width, portraitSel, credsSel] of [
  [375, ".trust-portrait", ".trust-credentials"],
  [1280, ".hero-portrait", ".hero-credentials"],
]) {
  test(`credentials stack one per line inside the portrait column at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/index.html");
    const items = page.locator(`${credsSel} > *`);
    await expect(items).toHaveCount(3);
    const boxes = await items.evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect()),
    );
    expect(boxes[1].top).toBeGreaterThan(boxes[0].top);
    expect(boxes[2].top).toBeGreaterThan(boxes[1].top);
    const portrait = await page
      .locator(portraitSel)
      .evaluate((el) => el.getBoundingClientRect().right);
    for (const b of boxes) expect(b.right).toBeLessThanOrEqual(portrait + 1);
  });
}

test("the lead does not repeat the trust bar's years claim", async ({
  page,
}) => {
  await page.goto("/index.html");
  await expect(page.locator("#about .about-lead")).not.toContainText(/\b20\b/);
});

test("stacked benefits keep a readable line length on a tablet", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto("/index.html");
  const widths = await page
    .locator("#about .about-benefits > li")
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
  for (const w of widths) expect(w).toBeLessThanOrEqual(641);
});
