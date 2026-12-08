import { expect, login, makeAccount, seedAccount, test, waitForAPI } from "./fixtures.js";
import { fillListing, makeListing } from "./listing-data.js";
import { captureDemo } from "./demo-capture.js";

test("ERR-01 keeps the listing draft after a simulated 503 and saves it on retry", async ({ page, api }, testInfo) => {
  const host = makeAccount("host");
  const listing = makeListing("Service Recovery Cabin");
  await seedAccount(api, host);
  await login(page, host);
  await page.goto("/listings/new");
  await fillListing(page, listing);

  const endpoint = `${testInfo.config.metadata.apiURL}/listings/new`;
  const message = "Listing service temporarily unavailable. Please try again.";
  const outage = async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }

    await route.fulfill({
      status: 503,
      headers: { "Access-Control-Allow-Origin": new URL(page.url()).origin },
      json: { error: message },
    });
  };
  await page.route(endpoint, outage);

  const submit = page.getByRole("button", { name: "Create Listing", exact: true });
  const failed = waitForAPI(page, "POST", "/listings/new");
  await submit.click();
  expect((await failed).status()).toBe(503);
  await expect(page.getByRole("alert")).toContainText(message);
  await expect(page).toHaveURL(/\/listings\/new$/);
  await expect(page.getByLabel(/listing title/i)).toHaveValue(listing.title);
  await expect(page.getByLabel(/price per night/i)).toHaveValue(String(listing.price));

  const before = await api.get("/listings");
  expect(before.status()).toBe(200);
  expect((await before.json()).listings.filter(({ owner }) => owner === host.email)).toEqual([]);
  await page.getByLabel(/listing title/i).scrollIntoViewIfNeeded();
  await captureDemo(page, "05-error-handling.png");

  await page.unroute(endpoint, outage);
  const retried = waitForAPI(page, "POST", "/listings/new");
  await submit.click();
  const saved = await retried;
  expect(saved.status()).toBe(200);
  const { listingId } = await saved.json();
  await expect(page.getByRole("heading", { name: listing.title })).toBeVisible();
  const after = await api.get("/listings");
  expect(after.status()).toBe(200);
  expect((await after.json()).listings.filter(({ owner }) => owner === host.email)).toEqual([
    expect.objectContaining({ id: Number(listingId), title: listing.title }),
  ]);
});
