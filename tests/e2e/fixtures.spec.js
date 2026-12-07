import { test, expect } from "./fixtures.js";

test.describe("Shared third-party-blocking fixture", () => {
  test("aborts googletagmanager.com and Railway chat-lead requests automatically", async ({
    page,
  }) => {
    const failedRequests = [];
    page.on("requestfailed", (request) => {
      failedRequests.push({
        hostname: new URL(request.url()).hostname,
        errorText: request.failure()?.errorText,
      });
    });

    await page.goto("/index.html");
    // This spec asserts the third-party requests were blocked, so it has to
    // wait for the network to settle before inspecting the failed list.
    // eslint-disable-next-line playwright/no-networkidle
    await page.waitForLoadState("networkidle");

    expect(
      failedRequests.some(
        (req) =>
          req.hostname.includes("googletagmanager.com") &&
          req.errorText === "net::ERR_FAILED",
      ),
    ).toBe(true);

    await page.evaluate(() =>
      fetch(
        "https://webhook-server-production-a5dd89ec.up.railway.app/api/chat-lead",
      ).catch(() => {}),
    );

    await expect
      .poll(() =>
        failedRequests.some(
          (req) =>
            req.hostname ===
              "webhook-server-production-a5dd89ec.up.railway.app" &&
            req.errorText === "net::ERR_FAILED",
        ),
      )
      .toBe(true);
  });

  test("does not block same-origin requests", async ({ page }) => {
    const response = await page.goto("/index.html");
    expect(response.status()).toBe(200);
  });
});
