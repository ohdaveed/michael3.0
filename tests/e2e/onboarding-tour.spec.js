import { test, expect } from "./fixtures.js";

// The eight ids the tour steps through, in order. They are named for what each
// step means rather than its position, so inserting a step does not renumber
// the anchors that js/onboarding-tour.js targets.
const STEP_IDS = [
  "step-request",
  "step-booking",
  "step-consultation",
  "step-fee-agreement",
  "step-documents",
  "step-design",
  "step-drafting",
  "step-signing",
];

test.describe("Guided process tour", () => {
  test("launches, advances, and can be closed", async ({ page }) => {
    await page.goto("/process.html");

    await page.locator("#start-tour-btn").click();

    const popoverTitle = page.locator(".driver-popover-title");
    await expect(popoverTitle).toHaveText("Welcome to the Guided Tour!");

    await page.locator(".driver-popover-next-btn").click();
    await expect(popoverTitle).toHaveText("Step 1: Request a Consultation");

    await page.locator(".driver-popover-close-btn").click();
    await expect(page.locator(".driver-popover")).toHaveCount(0);
  });

  test("every step the tour targets exists on the page", async ({ page }) => {
    await page.goto("/process.html");

    // A missing id leaves driver.js with nothing to highlight, and the tour
    // stalls on that step rather than failing loudly.
    for (const id of STEP_IDS) {
      await expect(page.locator(`#${id}`)).toHaveCount(1);
    }
    await expect(page.locator("#step-ongoing")).toHaveCount(1);
  });

  test("the numbered list holds the eight steps, support sitting outside it", async ({
    page,
  }) => {
    await page.goto("/process.html");

    await expect(page.locator(".process-steps > li")).toHaveCount(
      STEP_IDS.length,
    );
    // Ongoing support is not a step you complete, so it is a closing block
    // rather than a ninth list item.
    await expect(page.locator(".process-steps #step-ongoing")).toHaveCount(0);
  });
});
