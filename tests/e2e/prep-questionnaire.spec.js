import { test, expect } from "./fixtures.js";

// booking-confirmed.html is where Calendly sends visitors after they book.
// Its optional Jotform questionnaire is prefilled from Calendly's event
// details, which must never reach the address bar or analytics. Jotform and
// Calendly are never reached for real.
const PAGE = "/booking-confirmed.html";
const FORM = "https://form.jotform.com/263420162488053";
const DETAILS =
  "invitee_full_name=Jane%20Doe&invitee_email=jane%40example.com" +
  "&event_start_time=2026-12-10T18%3A00%3A00Z";

test.beforeEach(async ({ page }) => {
  await page
    .context()
    .route(/calendly\.com|jotform\.com/, (route) => route.abort());
});

const link = (page) => page.locator("#prepQuestionnaire a");

test.describe("Booking confirmation page", () => {
  test("is noindex and has no booking buttons in the page body or floating pill", async ({
    page,
  }) => {
    await page.goto(PAGE);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/,
    );
    await expect(page.locator('main a[data-cta="book-consult"]')).toHaveCount(
      0,
    );
    await expect(page.locator("#stickyCta")).toHaveCount(0);
  });

  test("shows the plain questionnaire link on a direct visit", async ({
    page,
  }) => {
    await page.goto(PAGE);
    await expect(link(page)).toBeVisible();
    await expect(link(page)).toHaveAttribute("href", FORM);
    await expect(link(page)).toHaveAttribute("target", "_blank");
  });

  test("prefills the form from Calendly's event details, then clears the URL", async ({
    page,
  }) => {
    await page.goto(`${PAGE}?${DETAILS}`);
    const url = new URL(await link(page).getAttribute("href"));
    expect(url.origin + url.pathname).toBe(FORM);
    // Jotform field unique names; see PREFILL in js/prep-questionnaire.js.
    expect(url.searchParams.get("q3_textbox1")).toBe("Jane Doe");
    expect(url.searchParams.get("q4_email2")).toBe("jane@example.com");
    expect(url.searchParams.get("event_start_time")).toBe(
      "2026-12-10T18:00:00Z",
    );
    expect(await page.evaluate(() => window.location.search)).toBe("");
  });

  // Calendly marks invitee_full_name and invitee_first_name "when applicable":
  // an event type collecting one name field sends the full name, and one
  // collecting first and last separately sends the halves.
  test("joins the name when Calendly sends it split in two", async ({
    page,
  }) => {
    await page.goto(
      `${PAGE}?invitee_first_name=Jane&invitee_last_name=Doe` +
        "&invitee_email=jane%40example.com",
    );
    const url = new URL(await link(page).getAttribute("href"));
    expect(url.searchParams.get("q3_textbox1")).toBe("Jane Doe");
    expect(url.searchParams.get("q4_email2")).toBe("jane@example.com");
  });

  test("keeps the full name Calendly sent rather than the halves", async ({
    page,
  }) => {
    await page.goto(
      `${PAGE}?invitee_full_name=Mary%20Anne%20Van%20Der%20Berg` +
        "&invitee_first_name=Mary&invitee_last_name=Berg",
    );
    const url = new URL(await link(page).getAttribute("href"));
    expect(url.searchParams.get("q3_textbox1")).toBe("Mary Anne Van Der Berg");
  });

  test("leaves the name off when Calendly sends neither form of it", async ({
    page,
  }) => {
    await page.goto(`${PAGE}?invitee_email=jane%40example.com`);
    const url = new URL(await link(page).getAttribute("href"));
    expect(url.searchParams.has("q3_textbox1")).toBe(false);
    expect(url.searchParams.get("q4_email2")).toBe("jane@example.com");
  });

  test("a reload keeps the link but not the prefill", async ({ page }) => {
    await page.goto(`${PAGE}?${DETAILS}`);
    await page.reload();
    await expect(link(page)).toHaveAttribute("href", FORM);
  });

  test("analytics never receives the invitee's details in the page URL", async ({
    page,
  }) => {
    await page.goto(
      `${PAGE}?${DETAILS}&invitee_first_name=Jane&invitee_last_name=Doe` +
        "&utm_source=calendly",
    );
    const location = await page.evaluate(() => {
      const config = Array.from(window.dataLayer, (entry) =>
        Array.from(entry),
      ).find((entry) => entry[0] === "config");
      return config?.[2]?.page_location;
    });
    expect(location).toBeTruthy();
    expect(location).not.toMatch(/invitee_|event_start|jane|example\.com/i);
    expect(location).toContain("utm_source=calendly");
  });
});
