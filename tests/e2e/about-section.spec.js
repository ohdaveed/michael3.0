import { test, expect } from "./fixtures.js";

// Homepage About: client-outcome headline, three benefits, one-line
// credentials that do not repeat the trust bar above it.
test.beforeEach(async ({ page }) => {
  await page
    .context()
    .route(/calendly\.com|tally\.so/, (route) => route.abort());
});

test("About leads with the client-outcome headline", async ({ page }) => {
  await page.goto("/index.html");
  await expect(page.locator("#about h2")).toHaveText(
    "Direct Counsel, From First Draft to Final Deed",
  );
  await expect(page.locator("#about .about-benefits h3")).toHaveText([
    "One-on-One Guidance",
    "Jargon-Free Clarity",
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
  await expect(scheduling).toContainText(
    "Meet by phone, Zoom, or Microsoft Teams",
  );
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
