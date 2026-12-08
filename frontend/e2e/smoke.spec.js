import { expect, test } from "@playwright/test";

test("SMOKE-01 loads the public landing page and its local listings API", async ({ page }, testInfo) => {
  const listings = page.waitForResponse(`${testInfo.config.metadata.apiURL}/listings`);
  await page.goto("/");

  const response = await listings;
  expect(response.ok()).toBe(true);
  expect(await response.json()).toEqual({ listings: expect.any(Array) });
  await expect(page.getByRole("heading", { name: "Available Listings" })).toBeVisible();
  await expect(page.getByRole("button", { name: /login$/i })).toBeVisible();
});
