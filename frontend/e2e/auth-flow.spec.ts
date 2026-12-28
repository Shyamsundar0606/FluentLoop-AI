import { expect, test } from "@playwright/test";

test("retired account links open the dashboard without a password form", async ({page}) => {
  await page.route("**/api/v1/**", route => route.fulfill({json:{user:{id:"fixture",display_name:"Test",preferences:{current_level:"a1"}}}, headers:{"Access-Control-Allow-Origin":new URL(page.url()).origin,"Access-Control-Allow-Credentials":"true"}}));
  for (const path of ["/login", "/register", "/forgot-password", "/verify-email", "/reset-password"]) {
    await page.goto(path);
    await expect(page).toHaveURL("/dashboard");
    await expect(page.getByRole("navigation",{name:"French levels"})).toBeVisible();
    await expect(page.locator("input[type=password],input[type=email]")).toHaveCount(0);
  }
});

test("an existing private browser session opens the dashboard directly", async ({page}) => {
  await page.route("**/api/v1/**", route => route.fulfill({
    json: {user: {id:"fixture", display_name:"Learner", preferences:{current_level:"a1"}}},
    headers: {"Access-Control-Allow-Origin":new URL(page.url()).origin,"Access-Control-Allow-Credentials":"true"},
  }));
  await page.goto("/");
  await expect(page).toHaveURL("/dashboard");
  await expect(page.getByRole("navigation",{name:"French levels"})).toBeVisible();
});
