import { readdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./fixtures.js";

// Automated axe-core scan of the primary pages, complementing (not replacing)
// the hand-written ARIA assertions in navigation.spec.js and faq.spec.js,
// which cover interaction states axe cannot reach on a static page.
//
// The blockThirdParty fixture from fixtures.js is auto-applied, so the scan
// never depends on Google Fonts or GTM loading.

// Reduced motion is required for coverage, not just stability. js/scroll-reveal.js
// gives `.animate` an opacity of 0 until it scrolls into view, and axe skips
// invisible elements outright — so without this, most of every page below the
// fold is never scanned at all, and whatever is mid-fade is sampled at a
// blended colour that never settles on screen. The `@media (prefers-reduced-
// motion: reduce)` block in css/base/accessibility.css forces `.animate` back
// to opacity 1, which both settles the transitions and makes the whole page
// visible to the scan.
//
// This has to be emulateMedia rather than `test.use({ reducedMotion })`:
// under Playwright 1.61.1 the context option leaves the media query matching
// `no-preference`, so the override never applies. This spec previously used
// the context option and disabled color-contrast and link-in-text-block, on
// the understanding that their failures needed a brand-palette decision. What
// it was really doing was reporting a page clean while three quarters of it
// went unread — including a nav that was illegible on three whole pages.
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

// Guards the above: if reduced motion silently stops applying again, the scan
// quietly shrinks to the above-the-fold content instead of failing, so assert
// the media query actually took hold before trusting any page's result.
test("reduced motion is actually emulated", async ({ page }) => {
  await page.goto("/index.html");
  const state = await page.evaluate(() => ({
    matches: matchMedia("(prefers-reduced-motion: reduce)").matches,
    revealed: getComputedStyle(document.querySelector(".animate")).opacity,
  }));
  expect(state).toEqual({ matches: true, revealed: "1" });
});

// The home hero is not a `.animate` element: .hero-content fades in from its
// own rule in css/components/hero.css, so the `.animate` override does not
// reach it. Check it actually stands still.
test("home hero does not animate under reduced motion", async ({ page }) => {
  await page.goto("/index.html");
  const hero = await page.evaluate(() => {
    const content = getComputedStyle(document.querySelector(".hero-content"));
    return {
      contentAnimation: content.animationName,
      contentOpacity: content.opacity,
    };
  });
  expect(hero).toEqual({ contentAnimation: "none", contentOpacity: "1" });
});

test("hero primary request CTA shows an immediate visible white focus ring on Tab", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/index.html");

  await page.locator(".nav-actions .nav-cta").focus();
  await page.keyboard.press("Tab");

  const requestBtn = page.locator('.hero [data-cta="request-consult"]');
  await expect(requestBtn).toBeFocused();

  const focusStyle = await requestBtn.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      outlineColor: cs.outlineColor,
      outlineStyle: cs.outlineStyle,
      outlineWidth: cs.outlineWidth,
      outlineOffset: cs.outlineOffset,
    };
  });
  expect(focusStyle).toEqual({
    outlineColor: "rgb(255, 255, 255)",
    outlineStyle: "solid",
    outlineWidth: "2px",
    outlineOffset: "3px",
  });
});

// Every built page. The four beyond the primary seven were the ones carrying
// the worst violations — the legal trio's entire nav failed, unscanned.
const PAGES = [
  "/index.html",
  "/services.html",
  "/estate-planning.html",
  "/living-trusts.html",
  "/advance-health-care-directive.html",
  "/probate.html",
  "/trust-administration.html",
  "/bay-area-virtual.html",
  "/about.html",
  "/process.html",
  "/results.html",
  "/faq.html",
  "/what-to-expect.html",
  "/contact.html",
  "/thank-you.html",
  "/booking-confirmed.html",
  "/privacy-policy.html",
  "/disclaimer.html",
  "/attorney-advertising.html",
  "/404.html",
  // The login-protected drafts (public/.htaccess), whichever exist now.
  ...readdirSync(new URL("../../public/", import.meta.url))
    .filter((f) => /^preview-[a-z0-9-]+\.html$/.test(f))
    .map((f) => `/${f}`),
];

for (const path of PAGES) {
  test(`${path} has no accessibility violations`, async ({ page }) => {
    await page.goto(path);

    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      // Everything *inside* the Jotform form iframe on contact.html is markup
      // Jotform serves and styles, which we can neither fix nor pin. It is
      // also loaded over the network, so whether the scan sees it at all
      // depends on timing. The frame-selector pair excludes the frame's
      // contents while leaving the <iframe> element itself in scope, so our
      // own markup on it (title, dimensions) is still checked.
      .exclude(["iframe[data-jotform-src]", "*"])
      // Same for the OpenStreetMap embed on contact.html: its map controls
      // are OpenStreetMap's markup, not ours.
      .exclude(["iframe.office-map-frame", "*"])
      .analyze();

    // Map before asserting so a failure prints the rule and the offending
    // selectors rather than a wall of axe's full node objects.
    expect(
      violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => n.target.join(" ")),
      })),
    ).toEqual([]);
  });
}

// Decorative icons are hidden in the served markup itself, not by a script
// after load, so they stay hidden when JS is slow, blocked or broken.
test("every decorative SVG is hidden in the server HTML", async ({
  request,
}) => {
  const unhidden = [];
  for (const path of PAGES) {
    const html = await (await request.get(path)).text();
    const tags = [...html.matchAll(/<svg\b[^>]*>/g)].map(([tag]) => tag);
    unhidden.push(
      ...tags
        .filter((tag) => !/role="img"/.test(tag))
        .filter(
          (tag) =>
            !/aria-hidden="true"/.test(tag) || !/focusable="false"/.test(tag),
        )
        .map((tag) => `${path}: ${tag.replace(/\s+/g, " ").slice(0, 80)}`),
    );
  }
  expect(unhidden).toEqual([]);
});

// scroll-reveal.js is what adds .visible, so with scripts off .animate must
// not start hidden. Runs without the reduced-motion emulation above, which
// would force opacity 1 on its own and hide a regression.
test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("below-the-fold .animate content is visible", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/index.html");
    const opacity = await page
      .locator(".parent-note .animate")
      .first()
      .evaluate((el) => getComputedStyle(el).opacity);
    expect(opacity).toBe("1");
  });
});
