import { test, expect } from "./fixtures.js";

test.describe("FAQ accordion", () => {
  test("expands one item and collapses others (exclusive toggle)", async ({
    page,
  }) => {
    await page.goto("/faq.html");

    const items = page.locator(".faq-item");
    const firstQuestion = items.nth(0).locator(".faq-question");
    const firstAnswer = items.nth(0).locator(".faq-answer");
    const secondQuestion = items.nth(1).locator(".faq-question");
    const secondAnswer = items.nth(1).locator(".faq-answer");

    await expect(firstQuestion).toHaveAttribute("aria-expanded", "false");
    await expect(firstAnswer).toBeHidden();

    await firstQuestion.click();
    await expect(firstQuestion).toHaveAttribute("aria-expanded", "true");
    await expect(firstAnswer).toBeVisible();

    await secondQuestion.click();
    await expect(secondQuestion).toHaveAttribute("aria-expanded", "true");
    await expect(secondAnswer).toBeVisible();
    await expect(firstQuestion).toHaveAttribute("aria-expanded", "false");
    await expect(firstAnswer).toBeHidden();

    await secondQuestion.click();
    await expect(secondQuestion).toHaveAttribute("aria-expanded", "false");
    await expect(secondAnswer).toBeHidden();
  });
});

test.describe("FAQ search", () => {
  test("matches an answer phrase across an HTML line break", async ({
    page,
  }) => {
    await page.goto("/faq.html");
    const phrase = "gross estate exceeds $208,850";

    await expect(async () => {
      await page.locator("#faqSearchInput").fill(phrase);
      await expect(page.locator("#faqSearchClear")).toBeVisible({
        timeout: 500,
      });
    }).toPass();

    await expect(page.locator("#faqSearchStatus")).toHaveText(
      `1 question found matching "${phrase}".`,
    );
    await expect(
      page.getByRole("button", {
        name: "Do I need a Living Trust if I have a Will?",
      }),
    ).toBeVisible();
  });

  test("filters to matching items and updates the live-region count", async ({
    page,
  }) => {
    await page.goto("/faq.html");

    await expect(page.locator(".faq-item")).toHaveCount(12);

    await expect(async () => {
      await page
        .locator("#faqSearchInput")
        .fill("How long does probate take in California");

      await expect(page.locator("#faqSearchStatus")).toHaveText(
        '1 question found matching "How long does probate take in California".',
        { timeout: 1000 },
      );
    }).toPass();

    await expect(
      page.locator(".faq-item", {
        hasText: "How long does probate take in California?",
      }),
    ).toBeVisible();
    await expect(
      page.locator(".faq-item", {
        hasText: "How much does a Living Trust cost?",
      }),
    ).toBeHidden();
  });

  test("shows the empty state for a query with no matches", async ({
    page,
  }) => {
    await page.goto("/faq.html");

    await expect(async () => {
      await page.locator("#faqSearchInput").fill("zzzznomatchzzzz");

      await expect(page.locator("#faqSearchStatus")).toHaveText(
        '0 questions found matching "zzzznomatchzzzz".',
        { timeout: 1000 },
      );
    }).toPass();

    await expect(page.locator("#faqNoResults")).toBeVisible();
  });

  test("clear button resets the search and re-shows all items", async ({
    page,
  }) => {
    await page.goto("/faq.html");

    await expect(async () => {
      await page
        .locator("#faqSearchInput")
        .fill("How long does probate take in California");

      await expect(page.locator(".faq-item:visible")).toHaveCount(1, {
        timeout: 1000,
      });
    }).toPass();

    await page.locator("#faqSearchClear").click();

    await expect(page.locator("#faqSearchInput")).toHaveValue("");
    await expect(page.locator(".faq-item:visible")).toHaveCount(12);
    await expect(page.locator("#faqSearchInput")).toBeFocused();
  });
});

test.describe("FAQ semantics", () => {
  for (const path of [
    "/faq.html",
    "/living-trusts.html",
    "/advance-health-care-directive.html",
    "/probate.html",
    "/estate-planning.html",
    "/trust-administration.html",
    "/bay-area-virtual.html",
  ]) {
    test(`questions on ${path} are type=button inside an unstyled h3`, async ({
      page,
    }) => {
      await page.goto(path);
      const state = await page.locator(".faq-question").evaluateAll((buttons) =>
        buttons.map((b) => ({
          type: b.getAttribute("type"),
          parent: b.parentElement.tagName,
          margin: getComputedStyle(b.parentElement).margin,
          size:
            getComputedStyle(b.parentElement).fontSize ===
            getComputedStyle(b.parentElement.parentElement).fontSize,
        })),
      );
      expect(state.length).toBeGreaterThan(0);
      for (const s of state) {
        expect(s).toEqual({
          type: "button",
          parent: "H3",
          margin: "0px",
          size: true,
        });
      }
    });
  }

  test("the search box is a labelled search field", async ({ page }) => {
    await page.goto("/faq.html");
    const input = page.getByRole("searchbox", {
      name: "Search frequently asked questions",
    });
    await expect(input).toHaveAttribute("type", "search");
    await expect(input).not.toHaveAttribute("aria-label", /.*/);
  });

  test("the result count is announced once typing pauses, not per keystroke", async ({
    page,
  }) => {
    await page.goto("/faq.html");
    const status = page.locator("#faqSearchStatus");
    const input = page.locator("#faqSearchInput");
    // Fuse.js loads by dynamic import; wait until the input is wired up. The
    // empty fill right after cancels the pending announcement.
    await expect(async () => {
      await input.fill("zzqqzzqq");
      await expect(page.locator("#faqNoResults")).toBeVisible({ timeout: 200 });
    }).toPass();
    await input.fill("");
    await page.evaluate(() => {
      window.__statusWrites = [];
      new MutationObserver(() =>
        window.__statusWrites.push(
          document.getElementById("faqSearchStatus").textContent,
        ),
      ).observe(document.getElementById("faqSearchStatus"), {
        childList: true,
        characterData: true,
        subtree: true,
      });
    });
    await input.pressSequentially("trust", { delay: 40 });
    // Filtering itself is not delayed: items drop out before any announcement.
    await expect(page.locator(".faq-item:visible")).not.toHaveCount(12, {
      timeout: 250,
    });
    expect(await page.evaluate(() => window.__statusWrites)).toEqual([]);
    await expect(status).toHaveText(/found matching "trust"\.$/);
    const writes = await page.evaluate(() => window.__statusWrites);
    expect(writes.filter(Boolean)).toHaveLength(1);
  });
});
