import { test, expect } from "./fixtures.js";

test.describe("Probate cost calculator", () => {
  test("calculates probate cost and savings for an entered estate value", async ({
    page,
  }) => {
    await page.goto("/index.html");

    await page.locator("#estateValueInput").fill("800000");
    await page.locator("#calcGoBtn").click();

    await expect(page.locator("#calcOutput")).toBeVisible();
    await expect(page.locator("#calcProbateCost")).toHaveText("$38,000");
    await expect(page.locator("#calcSavings")).toHaveText("$35,050 estimated");
    // An estimate, not a promised floor: no "at least" in the CTA.
    await expect(page.locator("#calcCta")).toHaveText(
      "Request a complimentary consultation →",
    );
    // Preselects the Living Trust package on the request form.
    await expect(page.locator("#calcCta")).toHaveAttribute(
      "href",
      "contact.html?service=TRUST_PACKAGE#message",
    );
  });

  test("uses the slider's value when the field is empty", async ({ page }) => {
    await page.goto("/index.html");

    await expect(page.locator("#calcSliderValue")).toHaveText("$800,000");
    await page.locator("#calcGoBtn").click();

    await expect(page.locator(".calc-error")).toBeHidden();
    await expect(page.locator("#calcProbateCost")).toHaveText("$38,000");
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

    const field = page.locator("#estateValueInput");
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(field).toHaveAttribute("aria-describedby", /\bcalcError\b/);

    // A valid value clears the error state again.
    await field.fill("800000");
    await page.locator("#calcGoBtn").click();
    await expect(field).not.toHaveAttribute("aria-invalid", /.*/);
    await expect(field).not.toHaveAttribute("aria-describedby", /calcError/);
  });

  test("withdraws a previous estimate when zero is submitted", async ({
    page,
  }) => {
    await page.goto("/index.html");
    const field = page.locator("#estateValueInput");
    const calculate = page.locator("#calcGoBtn");
    const output = page.locator("#calcOutput");
    const status = page.locator("#calcStatus");

    await field.fill("800000");
    await calculate.click();
    await expect(status).toContainText("$38,000");
    await field.fill("0");
    await calculate.click();

    await expect(page.locator(".calc-error")).toBeVisible();
    await expect(output).toBeHidden();
    await expect(status).toBeEmpty();
  });

  test("withdraws the estimate during an over-limit edit and resumes for a valid value", async ({
    page,
  }) => {
    await page.goto("/index.html");
    const field = page.locator("#estateValueInput");
    const output = page.locator("#calcOutput");
    const status = page.locator("#calcStatus");

    await field.fill("800000");
    await page.locator("#calcGoBtn").click();
    await expect(status).toContainText("$38,000");

    await field.fill("60000000");
    await expect(output).toBeHidden();
    await expect(status).toBeEmpty();
    await expect(page.locator(".calc-error")).toBeHidden();

    await field.fill("1000000");
    await expect(output).toBeVisible();
    await expect(page.locator("#calcProbateCost")).toHaveText("$46,000");
    await expect(status).toContainText("$46,000");
  });

  test("rejects an incomplete number instead of using the slider value", async ({
    page,
  }) => {
    await page.goto("/index.html");
    const field = page.locator("#estateValueInput");
    await field.press("-");
    expect(await field.evaluate((el) => el.validity.badInput)).toBe(true);
    await field.press("Enter");

    await expect(page.locator(".calc-error")).toBeVisible();
    await expect(field).toHaveValue("");
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#calcOutput")).toBeHidden();
  });

  test("shakes the field once per rejected calculation, not under reduced motion", async ({
    page,
  }) => {
    await page.goto("/index.html");
    const wrapper = page.locator(".calc-input-wrapper").first();
    const name = () =>
      wrapper.evaluate((el) => getComputedStyle(el).animationName);

    await page.locator("#estateValueInput").fill("-100");
    await page.locator("#calcGoBtn").click();
    await expect(wrapper).toHaveClass(/calc-input-wrapper--shake/);
    expect(await name()).toBe("calcShake");

    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await name()).toBe("none");
  });

  test("announces one settled summary, not every slider step", async ({
    page,
  }) => {
    await page.goto("/index.html");

    await expect(page.locator("#calcOutput")).not.toHaveAttribute(
      "aria-live",
      /.*/,
    );
    await expect(page.locator("#calcOutput")).toHaveAttribute(
      "aria-label",
      "Probate cost estimate",
    );
    await expect(page.locator(".calc-prefix")).toHaveAttribute(
      "aria-hidden",
      "true",
    );

    await page.locator("#estateValueInput").fill("800000");
    await page.locator("#calcGoBtn").click();
    await expect(page.locator("#calcStatus")).toHaveText(
      "Estimated statutory probate fees: $38,000. Estimated difference after the package's starting price: $35,050.",
    );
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
    await expect(slider).toHaveAttribute("aria-valuetext", "$1,000,000");
  });

  test("a tiny estate shows a combined fee exactly twice the per-role fee", async ({
    page,
  }) => {
    await page.goto("/index.html");

    // $10 is $0.40 a role: rounded separately, that read "$0 each" and "$1".
    await page.locator("#estateValueInput").fill("10");
    await page.locator("#calcGoBtn").click();

    await expect(page.locator("#calcPerRoleCost")).toHaveText("$0 each");
    await expect(page.locator("#calcProbateCost")).toHaveText("$0");
    // The slider pins to its start but does not claim $50,000 was entered.
    await expect(page.locator("#calcSliderValue")).toHaveText("under $50,000");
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

  // Cal. Prob. Code §§ 10800/10810: each role is paid on the gross estate.
  const CHECKPOINTS = [
    ["250000", "$8,000", "$16,000"],
    ["500000", "$13,000", "$26,000"],
    ["800000", "$19,000", "$38,000"],
    ["1000000", "$23,000", "$46,000"],
    ["1800000", "$31,000", "$62,000"],
    ["5000000", "$63,000", "$126,000"],
  ];
  for (const [value, perRole, combined] of CHECKPOINTS) {
    test(`$${value} shows ${perRole} per role and ${combined} combined`, async ({
      page,
    }) => {
      await page.goto("/index.html");
      await page.locator("#estateValueInput").fill(value);
      await page.locator("#calcGoBtn").click();
      await expect(page.locator("#calcPerRoleCost")).toHaveText(
        `${perRole} each`,
      );
      await expect(page.locator("#calcProbateCost")).toHaveText(combined);
      await expect(page.locator("#calcNote")).toBeHidden();
    });
  }

  test("notes the small-estate affidavit at or below $208,850", async ({
    page,
  }) => {
    await page.goto("/index.html");
    await page.locator("#estateValueInput").fill("208850");
    await page.locator("#calcGoBtn").click();
    await expect(page.locator("#calcNote")).toBeVisible();
    await expect(page.locator("#calcNote")).toContainText(
      "small-estate affidavit",
    );

    // The slider reaches down to $50,000, so the note follows it too.
    await page.locator("#estateValueSlider").evaluate((el) => {
      el.value = "300000";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await expect(page.locator("#calcNote")).toBeHidden();
  });

  test("above $25M, uses the schedule up to $25M and says the court sets the rest", async ({
    page,
  }) => {
    await page.goto("/index.html");
    await page.locator("#estateValueInput").fill("30000000");
    await page.locator("#calcGoBtn").click();
    await expect(page.locator("#calcPerRoleCost")).toHaveText("$188,000 each");
    await expect(page.locator("#calcProbateCost")).toHaveText("$376,000");
    await expect(page.locator("#calcNote")).toContainText(
      "the court sets a reasonable fee",
    );
  });
});
