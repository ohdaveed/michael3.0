import { test, expect } from "./fixtures.js";
import { MEETING_OPTIONS } from "../../public/js/consultation.js";

// Homepage About: client-outcome headline, three benefits, one-line
// credentials that do not repeat the trust bar above it.
test.beforeEach(async ({ page }) => {
  await page
    .context()
    .route(/calendly\.com|form\.jotform\.com/, (route) => route.abort());
});

test("About leads with the client-outcome headline", async ({ page }) => {
  await page.goto("/index.html");
  await expect(page.locator("#about h2")).toHaveText(
    "Direct Counsel, From First Draft to Final Deed",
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

test("About credentials are one line that does not repeat the trust bar", async ({
  page,
}) => {
  await page.goto("/index.html");
  const creds = page.locator("#about .about-credentials");
  await expect(creds).toContainText("State Bar of California #235888");
  await expect(creds).toContainText("Member in good standing");
  await expect(creds).toContainText(
    "J.D., New College of California School of Law",
  );
  await expect(creds).not.toContainText("20+");
  await expect(page.locator("#about .credentials")).toHaveCount(0);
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

test("credentials stack without stray separators on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/index.html");
  const creds = page.locator("#about .about-credentials");
  for (const sep of await creds.locator('[aria-hidden="true"]').all()) {
    await expect(sep).toBeHidden();
  }
  const tops = await creds
    .locator("span:not([aria-hidden])")
    .evaluateAll((els) =>
      els.map((el) => Math.round(el.getBoundingClientRect().top)),
    );
  expect(tops[1]).toBeGreaterThan(tops[0]);
  expect(tops[2]).toBeGreaterThan(tops[1]);
});

test("credentials keep their separators on one desktop line", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/index.html");
  const seps = page.locator('#about .about-credentials [aria-hidden="true"]');
  await expect(seps).toHaveCount(2);
  for (const sep of await seps.all()) await expect(sep).toBeVisible();
});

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
