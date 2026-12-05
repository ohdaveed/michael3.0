import { test, expect } from "./fixtures.js";

test.describe("Probate cost calculator", () => {
  test("calculates probate cost and savings for an entered estate value", async ({
    page,
  }) => {
    await page.goto("/index.html");

    await page.locator("#estateValueInput").fill("800000");
    await page.locator("#calcGoBtn").click();

    await expect(page.locator("#calcOutput")).toBeVisible();
    await expect(page.locator("#calcProbateCost")).toHaveText(
      "$38,000 minimum",
    );
    await expect(page.locator("#calcSavings")).toHaveText("$35,505 estimated");
    // An estimate, not a promised floor: no "at least" in the CTA.
    await expect(page.locator("#calcCta")).toHaveText(
      "Book a Complimentary Consultation (opens in a new tab) →",
    );
  });

  test("uses the slider's value when the field is empty", async ({ page }) => {
    await page.goto("/index.html");

    await expect(page.locator("#calcSliderValue")).toHaveText("$800,000");
    await page.locator("#calcGoBtn").click();

    await expect(page.locator(".calc-error")).toBeHidden();
    await expect(page.locator("#calcProbateCost")).toHaveText(
      "$38,000 minimum",
    );
    await expect(page.locator("#estateValueInput")).toHaveValue("800000");
  });

  test("shows an error for a non-positive estate value", async ({ page }) => {
    await page.goto("/index.html");

    await page.locator("#estateValueInput").fill("-100");
    await page.locator("#calcGoBtn").click();

    await expect(page.locator(".calc-error")).toBeVisible();
    await expect(page.locator(".calc-error")).toHaveText(
      "Please enter an estate value greater than $0 (e.g. 800000).",
    );
    await expect(page.locator("#calcOutput")).toBeHidden();
  });

  test("keeps the slider and number input in sync", async ({ page }) => {
    await page.goto("/index.html");

    const slider = page.locator("#estateValueSlider");
    await slider.evaluate((el) => {
      el.value = "1000000";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });

    await expect(page.locator("#estateValueInput")).toHaveValue("1000000");
    await expect(page.locator("#calcSliderValue")).toHaveText("$1,000,000");
  });

  test("rejects a value above the field's maximum", async ({ page }) => {
    await page.goto("/index.html");

    await page.locator("#estateValueInput").fill("99999999");
    // Beyond the slider's range, its label says so instead of misreporting.
    await expect(page.locator("#calcSliderValue")).toHaveText("$5,000,000+");
    await page.locator("#calcGoBtn").click();

    await expect(page.locator(".calc-error")).toHaveText(
      "Please enter a value up to $50,000,000. For larger estates, talk with Michael directly.",
    );
    await expect(page.locator("#calcOutput")).toBeHidden();
  });
});
