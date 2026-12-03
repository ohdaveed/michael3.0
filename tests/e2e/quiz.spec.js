import { test, expect } from "./fixtures.js";

test.describe("Estate readiness quiz", () => {
  test("walks through all questions and shows a tailored result", async ({
    page,
  }) => {
    await page.goto("/index.html");

    await page.locator("#quizStartBtn").click();
    await expect(page.locator("#quizQuestionsView")).toBeVisible();

    for (let i = 1; i <= 5; i++) {
      await expect(page.locator("#quizProgressLabel")).toHaveText(
        `Question ${i} of 5`,
      );
      await expect(page.locator("#quizProgress")).toHaveAttribute(
        "aria-valuenow",
        String(i),
      );
      await expect(page.locator("#quizProgress")).toHaveAttribute(
        "aria-valuemax",
        "5",
      );
      await page.getByRole("button", { name: /^no/i }).click();
    }

    await expect(page.locator("#quizResultView")).toBeVisible();
    await expect(page.locator(".quiz-result-score")).toHaveText("0/5");
    await expect(page.locator(".quiz-result-message")).toHaveText(
      "Your estate has 5 significant gaps.",
    );
    await expect(page.locator(".quiz-result-view")).toHaveClass(
      /quiz-result--urgent/,
    );
    // Focus lands on the result instead of dropping to <body>.
    await expect(page.locator(".quiz-result-message")).toBeFocused();
    // Every "No" is named, with the page that explains the fix.
    await expect(page.locator(".quiz-gap-list li")).toHaveCount(5);
    await expect(
      page.locator(".quiz-gap-list a", { hasText: "Explore Living Trusts" }),
    ).toHaveAttribute("href", "services.html#living-trusts");
    // Booking is the primary action, messaging the second door.
    const actions = page.locator(".quiz-result-actions a");
    await expect(actions.first()).toHaveClass(/btn-primary/);
    await expect(actions.first()).toHaveAttribute("data-cta", "book-consult");
    await expect(actions.nth(1)).toHaveAttribute(
      "href",
      "contact.html#contact",
    );

    await page.locator("#quizRetakeBtn").click();
    await expect(page.locator("#quizStartView")).toBeVisible();
    await expect(page.locator("#quizResultView")).toBeHidden();
  });

  test("doesn't count the dependents question as a gap when it doesn't apply", async ({
    page,
  }) => {
    await page.goto("/index.html");
    await page.locator("#quizStartBtn").click();
    for (let i = 1; i <= 4; i++) {
      await page.getByRole("button", { name: /^yes/i }).click();
    }
    await page.getByRole("button", { name: /^doesn't apply/i }).click();

    await expect(page.locator(".quiz-result-score")).toHaveText("4/4");
    await expect(page.locator(".quiz-result-message")).toHaveText(
      "Your estate looks well-prepared.",
    );
    await expect(page.locator(".quiz-gap-list")).toHaveCount(0);
  });
});
