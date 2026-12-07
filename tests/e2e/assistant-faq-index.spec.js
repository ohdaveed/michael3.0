import { test, expect } from "./fixtures.js";

test.describe("virtual:faq-index Vite plugin", () => {
  test("extracts FAQ entries with resolved tokens and plain text", async ({
    page,
  }) => {
    await page.goto("/index.html");

    const entries = await page.evaluate(async () => {
      const mod = await import("/@id/__x00__virtual:faq-index");
      return mod.FAQ_ENTRIES;
    });

    expect(Array.isArray(entries)).toBe(true);
    expect(entries.length).toBeGreaterThanOrEqual(10);

    const trustVsWill = entries.find((e) => e.id === "trust-vs-will");
    expect(trustVsWill).toBeDefined();
    expect(trustVsWill.question.trim().length).toBeGreaterThan(0);
    expect(trustVsWill.answer.trim().length).toBeGreaterThan(0);

    const hospitalTravel = entries.find((e) => e.id === "hospital-travel");
    expect(hospitalTravel).toBeDefined();
    expect(hospitalTravel.answer).toContain("$500");
    expect(hospitalTravel.answer).not.toContain("{{TRAVEL_FEE}}");

    for (const entry of entries) {
      expect(entry.id).toBeTruthy();
      expect(entry.question).not.toMatch(/<[^>]+>/);
      expect(entry.answer).not.toMatch(/<[^>]+>/);
      expect(entry.question).not.toMatch(/\{\{[^}]+\}\}/);
      expect(entry.answer).not.toMatch(/\{\{[^}]+\}\}/);
    }
  });
});
