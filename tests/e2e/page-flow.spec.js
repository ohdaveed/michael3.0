import { test, expect } from "./fixtures.js";

// Page flow fixes from the 2026-12-04 page-by-page audit (#102): each page
// tells its story in order and visitors reach what they came for in as few
// clicks as possible. Plan: docs/superpowers/plans/2026-12-04-page-flow-fixes.md

test.describe("Services", () => {
  test("the service chooser comes right after the sub-nav", async ({
    page,
  }) => {
    await page.goto("/services.html");
    expect(
      await page
        .locator("#sectionSubnav")
        .evaluate((n) => n.nextElementSibling.id),
    ).toBe("which-service");
    await expect(page.locator("#sectionSubnav a").first()).toHaveAttribute(
      "href",
      "#which-service",
    );
  });

  test("on a phone the sub-nav shows probate without scrolling sideways", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/services.html");
    const probate = page.locator('#sectionSubnav a[href="#practices"]');
    await expect(probate).toHaveText("Probate");
    const box = await probate.boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(375);
  });

  test("the chooser lists probate and trust administration", async ({
    page,
  }) => {
    await page.goto("/services.html");
    const chooser = page.locator("#which-service");
    // Probate links to its statutory fee breakdown, which sits in the same
    // "After a Death" section as the #probate-administration card.
    await expect(chooser.locator('a[href="#probate-fees"]')).toHaveCount(1);
    await expect(
      chooser.locator('a[href="#trust-administration"]'),
    ).toHaveCount(1);
  });

  test("on a phone the chooser starts within two screens", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/services.html");
    const top = await page
      .locator("#which-service")
      .evaluate((el) => el.getBoundingClientRect().top + scrollY);
    expect(top).toBeLessThan(812 * 2);
  });

  test("footer fee anchors land below the sticky sub-nav", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const id of [
      "living-trusts",
      "estate-planning",
      "wills-powers-of-attorney",
    ]) {
      await page.goto(`/services.html#${id}`);
      await expect(async () => {
        const navBottom = await page
          .locator("#sectionSubnav")
          .evaluate((el) => el.getBoundingClientRect().bottom);
        const top = await page
          .locator(`#${id}`)
          .evaluate((el) => el.getBoundingClientRect().top);
        expect(top).toBeGreaterThanOrEqual(navBottom - 1);
      }).toPass();
    }
  });
});

test.describe("Homepage", () => {
  test("sections follow the story order", async ({ page }) => {
    await page.goto("/");
    const order = await page
      .locator("main > section:not([hidden])")
      .evaluateAll((s) => s.map((x) => x.id || x.classList[0]));
    expect(order).toEqual([
      "hero",
      "trust-bar",
      "needs",
      "about",
      "why-probate",
      "probate-cost",
      "pricing",
      "funded",
      "results-highlights",
      "quiz",
      "parent-note",
      "request",
    ]);
  });

  test("why-probate sits before the calculator, compares side by side on desktop, stacks on mobile, and links to documents", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");

    const isBefore = await page
      .locator("#why-probate")
      .evaluate((el) => el.nextElementSibling?.id === "probate-cost");
    expect(isBefore).toBe(true);

    const cards = page.locator(".why-probate-card");
    await expect(cards).toHaveCount(2);
    const firstBox = await cards.nth(0).boundingBox();
    const secondBox = await cards.nth(1).boundingBox();
    expect(secondBox.x).toBeGreaterThanOrEqual(firstBox.x + firstBox.width);

    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 812 });
      const stacked = await page.evaluate(() => {
        const els = document.querySelectorAll(".why-probate-card");
        const a = els[0].getBoundingClientRect();
        const b = els[1].getBoundingClientRect();
        return {
          bTop: b.top,
          aBottom: a.bottom,
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        };
      });
      expect(stacked.bTop).toBeGreaterThanOrEqual(stacked.aBottom);
      expect(stacked.scrollWidth).toBeLessThanOrEqual(stacked.clientWidth);
    }

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.locator(".why-probate-bridge a").click();
    await expect(page).toHaveURL(/\/services\.html#documents$/);
  });
});

test.describe("FAQ", () => {
  const GROUPS = {
    "Trusts & Wills": [
      "trust-vs-will",
      "revocable-vs-irrevocable",
      "online-forms",
      "trustee-disagreements",
    ],
    "Cost, Timing & Updates": [
      "living-trust-cost",
      "funding-your-trust",
      "when-to-update",
    ],
    Probate: ["probate-timeline", "probate-attorney"],
    "Incapacity & Later Life": ["incapacity", "medi-cal", "hospital-travel"],
  };
  const LINKS = {
    "living-trust-cost": "/#pricing",
    "probate-timeline": "/#probate-cost",
    "trust-vs-will": "services.html#documents",
    "funding-your-trust": "services.html#funding-checklist",
    "medi-cal": "services.html#documents",
    "probate-attorney": "services.html#probate-administration",
  };

  test("questions are grouped under headings", async ({ page }) => {
    await page.goto("/faq.html");
    const groups = await page
      .locator(".faq-group")
      .evaluateAll((gs) =>
        gs.map((g) => [
          g.querySelector("h2").textContent.trim(),
          [...g.querySelectorAll(".faq-item")].map((i) => i.id),
        ]),
      );
    expect(Object.fromEntries(groups)).toEqual(GROUPS);
  });

  test("answers link to where the details live", async ({ page }) => {
    await page.goto("/faq.html");
    for (const [id, href] of Object.entries(LINKS)) {
      await expect(
        page.locator(`#${id} .faq-answer a[href="${href}"]`),
        id,
      ).toHaveCount(1);
    }
  });

  test("search hides empty groups and clearing restores them", async ({
    page,
  }) => {
    await page.goto("/faq.html");
    await expect(async () => {
      await page
        .locator("#faqSearchInput")
        .fill("How long does probate take in California");
      await expect(page.locator(".faq-group:visible")).toHaveCount(1, {
        timeout: 1000,
      });
    }).toPass();
    await expect(page.locator(".faq-group:visible h2")).toHaveText("Probate");
    await page.locator("#faqSearchClear").click();
    await expect(page.locator(".faq-group:visible")).toHaveCount(4);
  });

  test("a hash link still opens its answer", async ({ page }) => {
    await page.goto("/faq.html#medi-cal");
    await expect(page.locator("#medi-cal .faq-question")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });
});

test.describe("Thank-you", () => {
  test("offers no self-booking: Michael emails a time link after review", async ({
    page,
  }) => {
    await page.goto("/thank-you.html");
    await expect(page.locator("main [data-cta]")).toHaveCount(0);
    await expect(page.locator(".thank-you-actions a")).toHaveAttribute(
      "href",
      "process.html",
    );
    await expect(page.locator(".thank-you-hero")).toContainText(
      "email you a link to choose a consultation time",
    );
  });

  test("prep basics are on the page, with the full guide one link away", async ({
    page,
  }) => {
    await page.goto("/thank-you.html");
    await expect(page.locator(".thank-you-prep li")).toHaveCount(3);
    await expect(
      page.locator('.thank-you-prep a[href="what-to-expect.html#prepare"]'),
    ).toHaveCount(1);
  });

  test("on a phone the next-step button is on the first screen", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/thank-you.html");
    const box = await page
      .locator(".thank-you-actions a")
      .first()
      .boundingBox();
    expect(box.y + box.height).toBeLessThanOrEqual(812);
  });
});

test.describe("Booking confirmed", () => {
  test("the questionnaire is the primary action, above the prep list", async ({
    page,
  }) => {
    await page.goto("/booking-confirmed.html");
    const link = page.locator("#prepQuestionnaire a");
    await expect(link).toHaveClass(/\bbtn-primary\b/);
    const linkY = (await link.boundingBox()).y;
    const prepY = (
      await page
        .locator(".wte-body h2", { hasText: "How to prepare" })
        .boundingBox()
    ).y;
    expect(linkY).toBeLessThan(prepY);
    await expect(page.locator(".next-steps a.btn-primary")).toHaveCount(0);
  });
});

test.describe("What to Expect", () => {
  test("the heading fits visitors who haven't met Michael yet", async ({
    page,
  }) => {
    await page.goto("/what-to-expect.html");
    await expect(page.locator("h1")).toHaveText(
      "What to Expect From Your Complimentary Consultation",
    );
    await expect(page.locator("main")).not.toContainText("bottom of this page");
    await expect(page.locator(".wte-body")).toContainText(
      "Michael reviews each request personally",
    );
  });
});

test.describe("Results", () => {
  const SERVICE = {
    "case-01": "services.html#living-trusts",
    "case-02": "services.html#documents",
    "case-03": "services.html#trust-administration",
  };

  test("one disclaimer, no 'how to read' block", async ({ page }) => {
    await page.goto("/results.html");
    await expect(page.locator("main")).not.toContainText(
      "How to read these examples",
    );
    await expect(page.locator(".results-disclaimer")).toContainText(
      "composite",
    );
    await expect(page.locator(".cta-banner p").first()).not.toContainText(
      /illustrative/i,
    );
  });

  test("each case links to the service it used, and the target exists", async ({
    page,
  }) => {
    await page.goto("/results.html");
    for (const [id, href] of Object.entries(SERVICE)) {
      await expect(page.locator(`#${id} a.case-service-link`)).toHaveAttribute(
        "href",
        href,
      );
    }
    // Case 02 used an irrevocable trust; nothing about property character.
    await expect(
      page.locator("#case-02 a.case-service-link"),
    ).not.toContainText(/property/i);
    await page.goto("/services.html");
    for (const href of Object.values(SERVICE)) {
      await expect(page.locator(`#${href.split("#")[1]}`)).toHaveCount(1);
    }
  });
});

test.describe("Repeated wording", () => {
  test("the FAQ closes with its own heading", async ({ page }) => {
    await page.goto("/faq.html");
    await expect(page.locator(".cta-banner h2")).toHaveText(
      /Still Have\s*a Question\?/,
    );
    await page.goto("/process.html");
    await expect(page.locator(".cta-banner h2")).toHaveText(
      /Drafted, Signed,\s*and Funded/,
    );
  });

  test("contact states availability once", async ({ page }) => {
    await page.goto("/contact.html");
    const text = await page.locator("#contact").innerText();
    expect(text.match(/evenings/gi)).toHaveLength(1);
    expect(text.match(/Microsoft Teams/gi)).toHaveLength(1);
  });
});
