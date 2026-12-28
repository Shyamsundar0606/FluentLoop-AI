import { expect, test } from "@playwright/test";

test("local entry renders without external font services", async ({ page }) => {
  const external: string[] = [];
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (!["127.0.0.1", "localhost", "::1"].includes(url.hostname)) {
      external.push(url.hostname);
      await route.abort();
    } else {
      await route.continue();
    }
  });
  await page.route("**/api/v1/auth/me", route => route.fulfill({
    status: 401, json: { detail: "Unauthorized" },
    headers: { "access-control-allow-origin": new URL(process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3001").origin, "access-control-allow-credentials": "true" },
  }));
  await page.goto("/");
  await expect(page.getByRole("alert").filter({ hasText: "Could not open your local dashboard." })).toHaveText("Could not open your local dashboard.");
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(external).toEqual([]);
});
