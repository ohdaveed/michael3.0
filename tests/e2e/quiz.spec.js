import { test, expect } from "./fixtures.js";

const progress = (page) => page.locator("#quizProgressLabel");

test.describe("Estate readiness quiz", () => {
  test("with no plan, skips the follow-ups and lists next steps", async ({
    page,
  }) => {
    await page.goto("/index.html");

    await page.locator("#quizStartBtn").click();
    await expect(page.locator("#quizQuestionsView")).toBeVisible();
    await expect(progress(page)).toHaveText("Question 1 of 5");

    await page.getByRole("button", { name: /^no/i }).click();
    // "Reviewed recently?" and "funded?" only make sense with a plan, so a
    // "No" to the first question drops them and the total shrinks.
    await expect(progress(page)).toHaveText("Question 2 of 3");
    await expect(page.locator("#quizProgress")).toHaveAttribute(
      "aria-valuemax",
      "3",
    );
    await page.getByRole("button", { name: /^no/i }).click();
    await expect(progress(page)).toHaveText("Question 3 of 3");
    await page.getByRole("button", { name: /^no/i }).click();

    await expect(page.locator("#quizResultView")).toBeVisible();
    await expect(page.locator(".quiz-result-message")).toHaveText(
      "Here's what to look at next.",
    );
    // Next steps, not a grade.
    await expect(page.locator("#quizResultView")).not.toContainText(/\d\/\d/);
    // Focus lands on the result instead of dropping to <body>.
    await expect(page.locator(".quiz-result-message")).toBeFocused();
    await expect(page.locator(".quiz-gap-list li")).toHaveCount(3);
    await expect(page.locator(".quiz-gap-list")).not.toContainText(
      "review of your plan",
    );
    await expect(
      page.locator(".quiz-gap-list a", { hasText: "About living trusts" }),
    ).toHaveAttribute("href", "living-trusts.html");
    // One action: request a consultation through the contact form.
    const actions = page.locator(".quiz-result-actions a");
    await expect(actions).toHaveCount(1);
    await expect(actions.first()).toHaveClass(/btn-primary/);
    await expect(actions.first()).toHaveAttribute(
      "data-cta",
      "request-consult",
    );
    // A missing trust or will maps to one product, so the form is prefilled.
    await expect(actions.first()).toHaveAttribute(
      "href",
      "contact.html?service=TRUST_PACKAGE#message",
    );

    await page.locator("#quizRetakeBtn").click();
    await expect(page.locator("#quizStartView")).toBeVisible();
    await expect(page.locator("#quizResultView")).toBeHidden();
  });

  test("with a plan, asks whether the trust is funded", async ({ page }) => {
    await page.goto("/index.html");
    await page.locator("#quizStartBtn").click();

    await page.getByRole("button", { name: /^yes/i }).click(); // plan
    await page.getByRole("button", { name: /^yes/i }).click(); // reviewed
    await expect(progress(page)).toHaveText("Question 3 of 5");
    await expect(page.locator(".quiz-question-text")).toContainText(
      "deeded to your trust",
    );
    await page.getByRole("button", { name: /^no/i }).click(); // funded
    await page.getByRole("button", { name: /^yes/i }).click(); // directives
    await page.getByRole("button", { name: /^doesn't apply/i }).click();

    await expect(page.locator(".quiz-gap-list li")).toHaveCount(1);
    await expect(page.locator(".quiz-gap-list")).toContainText(
      "Funding the trust",
    );
  });

  test("Back returns to the previous question with its answer marked", async ({
    page,
  }) => {
    await page.goto("/index.html");
    await page.locator("#quizStartBtn").click();
    await expect(page.locator("#quizBackBtn")).toHaveCount(0);

    await page.getByRole("button", { name: /^yes/i }).click();
    await page.locator("#quizBackBtn").click();

    await expect(progress(page)).toHaveText("Question 1 of 5");
    await expect(page.getByRole("button", { name: /^yes/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("doesn't count the dependents question when it doesn't apply", async ({
    page,
  }) => {
    await page.goto("/index.html");
    await page.locator("#quizStartBtn").click();
    for (let i = 1; i <= 4; i++) {
      await page.getByRole("button", { name: /^yes/i }).click();
    }
    await page.getByRole("button", { name: /^doesn't apply/i }).click();

    await expect(page.locator(".quiz-result-message")).toHaveText(
      "Your plan covers the basics.",
    );
    await expect(page.locator(".quiz-gap-list")).toHaveCount(0);
  });
});
