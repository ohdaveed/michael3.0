import { test, expect } from "./fixtures.js";

test.describe("Trust funding checklist", () => {
  test("updates progress as items are checked", async ({ page }) => {
    await page.goto("/services.html");

    await expect(page.locator("#fundingProgressLabel")).toHaveText(
      "0 of 6 assets retitled",
    );
    await expect(page.locator("#fundingProgress")).toHaveAttribute(
      "aria-valuenow",
      "0",
    );

    await page.locator('[data-funding-id="home"]').check();

    await expect(page.locator("#fundingProgressLabel")).toHaveText(
      "1 of 6 assets retitled",
    );
    await expect(page.locator("#fundingProgress")).toHaveAttribute(
      "aria-valuenow",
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
