import { test, expect } from "./fixtures.js";

test.describe("Trust funding checklist", () => {
  test("updates progress as items are checked", async ({ page }) => {
    await page.goto("/services.html");

    await expect(page.locator("#fundingProgressLabel")).toHaveText(
      "0 of 6 assets retitled",
    );
    await expect(page.locator("#fundingProgress")).toHaveAttribute(
      "value",
      "0",
    );

    await page.locator('[data-funding-id="home"]').check();

    await expect(page.locator("#fundingProgressLabel")).toHaveText(
      "1 of 6 assets retitled",
    );
    await expect(page.locator("#fundingProgress")).toHaveAttribute(
      "value",
      "17",
    );
  });

  test("persists checked state across a reload", async ({ page }) => {
    await page.goto("/services.html");

    await page.locator('[data-funding-id="home"]').check();
    await page.locator('[data-funding-id="bank"]').check();
    await expect(page.locator("#fundingProgressLabel")).toHaveText(
      "2 of 6 assets retitled",
    );

    await page.reload();

    await expect(page.locator('[data-funding-id="home"]')).toBeChecked();
    await expect(page.locator('[data-funding-id="bank"]')).toBeChecked();
    await expect(
      page.locator('[data-funding-id="brokerage"]'),
    ).not.toBeChecked();
    await expect(page.locator("#fundingProgressLabel")).toHaveText(
      "2 of 6 assets retitled",
    );
  });

  test("synchronizes checks, unchecks, and reset across open tabs", async ({
    context,
    page,
  }) => {
    await context.route(
      /googletagmanager\.com|fonts\.(googleapis|gstatic)\.com/,
      (route) => route.abort(),
    );
    const secondTab = await context.newPage();
    await page.goto("/services.html");
    await secondTab.goto("/services.html");

    const home = '[data-funding-id="home"]';
    const bank = '[data-funding-id="bank"]';
    const label = "#fundingProgressLabel";
    await page.locator(home).check();
    await secondTab.locator(bank).check();

    for (const tab of [page, secondTab]) {
      await expect(tab.locator(label)).toHaveText("2 of 6 assets retitled");
      await expect(tab.locator(home)).toBeChecked();
      await expect(tab.locator(bank)).toBeChecked();
    }

    await page.locator(home).uncheck();
    await expect(secondTab.locator(home)).not.toBeChecked();
    await expect(secondTab.locator(label)).toHaveText("1 of 6 assets retitled");

    await secondTab.locator("#fundingResetBtn").click();
    await expect(page.locator(bank)).not.toBeChecked();
    await expect(page.locator(label)).toHaveText("0 of 6 assets retitled");
    await expect(page.locator("#fundingResetBtn")).toBeHidden();
  });

  test("resets checked items and localStorage via the Reset checklist button", async ({
    page,
  }) => {
    await page.goto("/services.html");

    const resetBtn = page.locator("#fundingResetBtn");
    await expect(resetBtn).toBeHidden();

    await page.locator('[data-funding-id="home"]').check();
    await page.locator('[data-funding-id="bank"]').check();
    await expect(resetBtn).toBeVisible();

    await resetBtn.click();

    await expect(page.locator('[data-funding-id="home"]')).not.toBeChecked();
    await expect(page.locator('[data-funding-id="bank"]')).not.toBeChecked();
    await expect(page.locator("#fundingProgressLabel")).toHaveText(
      "0 of 6 assets retitled",
    );
    await expect(resetBtn).toBeHidden();

    await page.reload();
    await expect(page.locator('[data-funding-id="home"]')).not.toBeChecked();
    await expect(page.locator('[data-funding-id="bank"]')).not.toBeChecked();
    await expect(page.locator("#fundingProgressLabel")).toHaveText(
      "0 of 6 assets retitled",
    );
  });
});

// Audit #268: a full checklist ends with a next step, not just a count.
test("a full checklist shows the next step", async ({ page }) => {
  await page.goto("/services.html");
  const note = page.locator("#fundingCompleteNote");
  const boxes = page.locator("#fundingChecklistList input[type=checkbox]");
  await expect(note).toBeHidden();
  const count = await boxes.count();
  for (let i = 0; i < count - 1; i++) await boxes.nth(i).check();
  await expect(note).toBeHidden();
  await boxes.nth(count - 1).check();
  await expect(note).toBeVisible();
  await expect(
    note.locator('a[href="mailto:michael@lehr-law.com"]'),
  ).toBeVisible();
  await boxes.nth(0).uncheck();
  await expect(note).toBeHidden();
});

test("draws the check in on tick and skips the motion when reduced", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/services.html");
  const box = page.locator('[data-funding-id="home"]');
  const check = () =>
    box.evaluate((el) => ({
      bg: getComputedStyle(el).backgroundColor,
      clip: getComputedStyle(el, "::after").clipPath,
      transition: getComputedStyle(el, "::after").transitionDuration,
    }));

  expect((await check()).clip).toBe("inset(0px 100% 0px 0px)");
  await box.check();
  const after = await check();
  expect(after.bg).toBe("rgb(11, 29, 51)");
  expect(after.clip).toBe("inset(0px)");
  expect(after.transition).toBe("0s");
});
