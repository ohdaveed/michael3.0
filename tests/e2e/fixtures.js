import { test as base, expect } from "@playwright/test";

// Auto-applied (no need to reference it in test args) to every test that
// imports `test` from this file. Blocks GA's external script and Google
// Fonts so specs never depend on, or send real traffic to, third-party
// services — the same blocking send-a-message.spec.js does inline, moved
// here once so the other 8 spec files don't repeat it.
export const test = base.extend({
  blockThirdParty: [
    async ({ page }, use) => {
      await page.route(
        /googletagmanager\.com|fonts\.(googleapis|gstatic)\.com/,
        (route) => route.abort(),
      );
      await use();
    },
    { auto: true },
  ],
});

// gtag.js and the GTM container load only on lehr-law.com hosts
// (partials/head-analytics.html). Serves the dev build under the live
// hostname so a spec can see them load; the fixture above still aborts the
// Google requests, so nothing is sent.
export const gotoAsLiveSite = async (page, baseURL, path) => {
  await page.route("https://www.lehr-law.com/**", async (route) => {
    const url = route
      .request()
      .url()
      .replace("https://www.lehr-law.com", baseURL);
    await route.fulfill({ response: await route.fetch({ url }) });
  });
  return page.goto(`https://www.lehr-law.com${path}`);
};

export { expect };
