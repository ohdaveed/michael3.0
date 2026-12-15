// tests/e2e/navigation.spec.js
import { test, expect } from "./fixtures.js";

const MOBILE_VIEWPORT = { width: 390, height: 844 };
const PAGES = ["/index.html", "/faq.html"];

test.describe("Mobile navigation menu", () => {
  test.use({ viewport: MOBILE_VIEWPORT });

  for (const path of PAGES) {
    test(`opens and closes with Escape on ${path}`, async ({ page }) => {
      await page.goto(path);

      const navLinks = page.locator(".nav-links");

      await expect(navLinks).toHaveAttribute("aria-hidden", "true");
      await expect(
        page.getByRole("button", { name: /open menu/i }),
      ).toHaveAttribute("aria-expanded", "false");

      await page.getByRole("button", { name: /open menu/i }).click();

      await expect(navLinks).toHaveClass(/open/);
      const drawerMetrics = await navLinks.evaluate((el) => ({
        bottom: Math.round(el.getBoundingClientRect().bottom),
        viewportHeight: window.innerHeight,
        backgroundColor: getComputedStyle(el).backgroundColor,
      }));
      expect(drawerMetrics.bottom).toBeGreaterThanOrEqual(
        drawerMetrics.viewportHeight - 1,
      );
      expect(drawerMetrics.backgroundColor).toBe("rgb(11, 29, 51)");
      await expect(navLinks).toHaveAttribute("aria-hidden", "false");
      await expect(
        page.getByRole("button", { name: /close menu/i }),
      ).toHaveAttribute("aria-expanded", "true");
      await expect(page.locator("main")).toHaveAttribute("inert", "");
      await expect(navLinks.locator("a").first()).toBeFocused();

      await page.keyboard.press("Escape");

      await expect(navLinks).not.toHaveClass(/open/);
      await expect(navLinks).toHaveAttribute("aria-hidden", "true");
      await expect(
        page.getByRole("button", { name: /open menu/i }),
      ).toBeFocused();
      await expect(page.locator("main")).not.toHaveAttribute("inert", "");
    });
  }

  test("traps Tab focus while open", async ({ page }) => {
    await page.goto("/index.html");
    await page.getByRole("button", { name: /open menu/i }).click();

    const focusable = page.locator(".nav-links a, .nav-links button");
    const last = focusable.last();
    await last.focus();

    await page.keyboard.press("Tab");
    await expect(focusable.first()).toBeFocused();

    await page.keyboard.press("Shift+Tab");
    await expect(last).toBeFocused();
  });
});

test.describe("Mobile drawer actions", () => {
  test("offers the phone number and consultation request link in the drawer at 390px", async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    await page.goto("/index.html");
    await page.getByRole("button", { name: /open menu/i }).click();

    const navLinks = page.locator(".nav-links");
    await expect(navLinks.locator('a[href^="tel:"]')).toBeVisible();
    await expect(
      navLinks.locator('[data-cta="request-consult"]'),
    ).toBeVisible();
  });

  for (const width of [320, 375]) {
    test(`keeps the consultation button inside the screen at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/index.html");
      await page.getByRole("button", { name: /open menu/i }).click();

      const box = await page
        .locator(".nav-links.open .nav-drawer-cta")
        .boundingBox();
      // At least a 1rem gutter on each side, so the border never meets the
      // screen edge.
      expect(box.x).toBeGreaterThanOrEqual(16);
      expect(box.x + box.width).toBeLessThanOrEqual(width - 16);
    });
  }

  test("keeps them out of the drawer at 900px, where the bar shows them", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 900, height: 900 });
    await page.goto("/index.html");
    await page.getByRole("button", { name: /open menu/i }).click();

    const navLinks = page.locator(".nav-links");
    await expect(navLinks.locator(".nav-drawer-only")).toHaveCount(2);
    await expect(navLinks.locator(".nav-drawer-only").first()).toBeHidden();
    await expect(navLinks.locator(".nav-drawer-only").last()).toBeHidden();
    await expect(page.locator(".nav-actions .nav-cta")).toBeVisible();

    // The trap must wrap from the last visible link, not a hidden one.
    const lastVisible = navLinks.locator('a[href="contact.html#contact"]');
    await lastVisible.focus();
    await page.keyboard.press("Tab");
    await expect(navLinks.locator("a").first()).toBeFocused();
  });
});

test.describe("Active nav link", () => {
  test("marks the current page's nav link with aria-current", async ({
    page,
  }) => {
    await page.goto("/services.html");
    await expect(
      page.locator('.nav-links a[href="services.html"]'),
    ).toHaveAttribute("aria-current", "page");
  });

  test("marks Contact current on contact.html with any hash or no hash", async ({
    page,
  }) => {
    for (const url of ["/contact.html", "/contact.html#message"]) {
      await page.goto(url);
      await expect(
        page.locator('.nav-links a[href="contact.html#contact"]'),
      ).toHaveAttribute("aria-current", "page");
    }
  });

  test("marks About current on about.html and off on the homepage", async ({
    page,
  }) => {
    await page.goto("/about.html");
    await expect(
      page.locator('.nav-links a[href="about.html"]'),
    ).toHaveAttribute("aria-current", "page");
    await page.goto("/index.html");
    await expect(
      page.locator('.nav-links a[href="about.html"]'),
    ).not.toHaveAttribute("aria-current", /.*/);
  });

  test("marks Services active on child practice pages", async ({ page }) => {
    for (const url of [
      "/estate-planning.html",
      "/living-trusts.html",
      "/probate.html",
      "/trust-administration.html",
    ]) {
      await page.goto(url);
      await expect(
        page.locator('.nav-links a[href="services.html"]'),
      ).toHaveAttribute("aria-current", "true");
    }
  });
});

test.describe("Mobile menu across the responsive breakpoint", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("closes and releases the page when resized to desktop while open", async ({
    page,
  }) => {
    await page.goto("/index.html");

    await page.getByRole("button", { name: /open menu/i }).click();
    await expect(page.locator(".nav-links")).toHaveClass(/open/);
    await expect(page.locator("main")).toHaveAttribute("inert", "");

    // Cross the 1240px breakpoint in css/responsive/general.css. The menu is
    // no longer reachable — the toggle is display:none above it — so if the
    // open state is not torn down, `inert` on main/footer and the locked body
    // scroll strand the desktop page with no way to recover.
    await page.setViewportSize({ width: 1280, height: 800 });

    await expect(page.locator("main")).not.toHaveAttribute("inert", "");
    await expect(page.locator("footer")).not.toHaveAttribute("inert", "");
    await expect(page.locator(".nav-links")).not.toHaveClass(/open/);
    // The inline style is what setMobileMenuState controls; the stylesheet
    // independently sets overflow-x: hidden on body, so the computed value
    // stays "hidden auto" either way and would not catch a regression.
    await expect
      .poll(() => page.locator("body").evaluate((el) => el.style.overflow))
      .toBe("");
    // Desktop links are visible, so they must not be hidden from assistive tech.
    await expect(page.locator(".nav-links")).not.toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });
});

test.describe("Header navigation fits without horizontal overflow", () => {
  const VIEWPORTS = [769, 900, 1025, 1240, 1241, 1280, 1440];

  for (const path of ["/contact.html", "/index.html"]) {
    test(`${path} nav fits within viewport across desktop and tablet widths`, async ({
      page,
    }) => {
      await page.goto(path);

      for (const width of VIEWPORTS) {
        await page.setViewportSize({ width, height: 900 });

        const metrics = await page.evaluate(() => {
          const container = document.querySelector("#nav .container");
          const cta = document.querySelector("#nav .nav-cta");
          return {
            innerWidth: window.innerWidth,
            scrollWidth: container.scrollWidth,
            clientWidth: container.clientWidth,
            ctaRight: cta.getBoundingClientRect().right,
          };
        });

        expect(
          metrics.scrollWidth,
          `${path} at ${width}px: #nav .container overflows`,
        ).toBeLessThanOrEqual(metrics.clientWidth + 1);
        expect(
          metrics.ctaRight,
          `${path} at ${width}px: .nav-cta clips right edge`,
        ).toBeLessThanOrEqual(metrics.innerWidth);

        const isCollapsed = width <= 1240;
        await expect(page.locator(".mobile-toggle")).toBeVisible({
          visible: isCollapsed,
        });
        await expect(page.locator(".nav-links")).toBeVisible({
          visible: !isCollapsed,
        });
      }
    });
  }
});

// smooth-scroll.js cancels the browser's own jump, so it has to move focus
// itself or a keyboard user stays on the skip link (#148 A11Y-01).
test.describe("Skip link", () => {
  for (const path of ["/index.html", "/faq.html", "/privacy-policy.html"]) {
    test(`moves keyboard focus into main on ${path}`, async ({ page }) => {
      await page.goto(path);
      await page.keyboard.press("Tab");
      await expect(page.locator(".skip-link")).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.locator("#main")).toBeFocused();

      await page.keyboard.press("Tab");
      const insideMain = await page.evaluate(() =>
        document.getElementById("main").contains(document.activeElement),
      );
      expect(insideMain).toBe(true);
    });
  }
});

test("the site nav sits in a header banner landmark", async ({ page }) => {
  await page.goto("/index.html");
  await expect(page.getByRole("banner")).toHaveCount(1);
  await expect(
    page.getByRole("banner").getByRole("navigation", { name: "Primary" }),
  ).toHaveCount(1);
});

test.describe("404 page", () => {
  test("is noindex and offers working links back into the site", async ({
    page,
    request,
  }) => {
    await page.goto("/404.html");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/,
    );
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
    const main = page.locator("main");
    for (const href of ["/", "/services.html", "/contact.html"]) {
      await expect(main.locator(`a[href="${href}"]`)).toBeVisible();
      expect((await request.get(href)).status(), href).toBe(200);
    }
  });

  test("uses only root-absolute links, so it works at any depth", async ({
    request,
  }) => {
    const html = await (await request.get("/404.html")).text();
    const relative = [...html.matchAll(/\b(?:href|src)="([^"]*)"/g)]
      .map((m) => m[1])
      .filter((u) => !/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(u));
    expect(relative).toEqual([]);
  });
});

test.describe("head hints", () => {
  test("every page links the web manifest, and its icons resolve", async ({
    page,
    request,
  }) => {
    await page.goto("/index.html");
    const href = await page
      .locator('link[rel="manifest"]')
      .getAttribute("href");
    const manifest = await (
      await request.get(new URL(href, page.url()).pathname)
    ).json();
    expect(manifest.name).toBe("Michael Lehr, Attorney at Law");
    for (const icon of manifest.icons) {
      expect((await request.get(icon.src)).status(), icon.src).toBe(200);
    }
  });

  test("embed origins are preconnected where they are used", async ({
    page,
  }) => {
    const hints = async (path) => {
      await page.goto(path);
      return page
        .locator('link[rel="preconnect"]')
        .evaluateAll((ls) => ls.map((l) => l.getAttribute("href")));
    };
    expect(await hints("/index.html")).toEqual(
      expect.arrayContaining(["https://www.googletagmanager.com"]),
    );
    expect(await hints("/index.html")).not.toEqual(
      expect.arrayContaining([expect.stringContaining("calendly.com")]),
    );
    expect(await hints("/contact.html")).toEqual(
      expect.arrayContaining([
        "https://www.googletagmanager.com",
        "https://form.jotform.com",
      ]),
    );
  });
});
