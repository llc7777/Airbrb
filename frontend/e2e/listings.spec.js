import { expect, login, makeAccount, seedAccount, test, waitForAPI } from "./fixtures.js";
import { availability, cabinThumbnail, fillListing, makeListing } from "./listing-data.js";
import { captureDemo } from "./demo-capture.js";

const initialThumbnail = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAUAAAAFCAYAAACNbyblAAAAHElEQVQI12P4//8/w38GIAXDIBKE0DHxgljNBAAO9TXL0Y4OHwAAAABJRU5ErkJggg==";

test("LIST-01 creates, edits, and publishes a listing that survives reload", async ({ page, api, browser, baseURL }) => {
  const host = makeAccount("host");
  const listing = makeListing("Cedar Ridge Cabin");
  await seedAccount(api, host);
  await login(page, host);
  await page.getByRole("button", { name: /my hosting$/i }).click();
  await page.getByRole("button", { name: /create listing$/i }).click();
  await fillListing(page, { ...listing, thumbnail: initialThumbnail });

  const create = waitForAPI(page, "POST", "/listings/new");
  await page.getByRole("button", { name: "Create Listing", exact: true }).click();
  const created = await create;
  expect(created.status()).toBe(200);
  const { listingId } = await created.json();
  await expect(page.getByRole("heading", { name: listing.title })).toBeVisible();

  const updatedTitle = listing.title.replace("Cabin", "Retreat");
  await page.getByRole("button", { name: "Edit Listing" }).click();
  const titleInput = page.getByLabel(/listing title/i);
  await expect(titleInput).toHaveValue(listing.title);
  await titleInput.fill(updatedTitle);
  await page.getByLabel(/price per night/i).fill("210");
  await page.getByLabel(/thumbnail \(base64 or url\)/i).fill(cabinThumbnail);
  const edit = waitForAPI(page, "PUT", `/listings/${listingId}`);
  await page.getByRole("button", { name: "Save Changes" }).click();
  expect((await edit).status()).toBe(200);

  await expect(page).toHaveURL(/\/hosted-listings$/);
  await page.reload();
  await expect(page.getByRole("heading", { name: updatedTitle })).toBeVisible();
  await expect(page.getByRole("heading", { name: listing.title })).toHaveCount(0);
  await expect(page.getByText("$210 / night", { exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: updatedTitle })).toHaveJSProperty("naturalWidth", 2100);
  const saved = await api.get(`/listings/${listingId}`);
  expect(saved.status()).toBe(200);
  expect((await saved.json()).listing).toMatchObject({ title: updatedTitle, price: 210, published: false });

  await page.getByRole("button", { name: "Publish", exact: true }).click();
  const publishDialog = page.getByRole("dialog");
  await publishDialog.getByLabel("Start Date").fill(availability.start);
  await publishDialog.getByLabel("End Date").fill(availability.end);
  const publish = waitForAPI(page, "PUT", `/listings/publish/${listingId}`);
  await publishDialog.getByRole("button", { name: "Publish Listing" }).click();
  expect((await publish).status()).toBe(200);
  await expect(page.getByRole("button", { name: "Unpublish", exact: true })).toBeVisible();

  const visitor = await browser.newContext({ baseURL });
  try {
    const publicPage = await visitor.newPage();
    await publicPage.goto("/");
    await expect(publicPage.getByRole("heading", { name: updatedTitle })).toBeVisible();
  } finally {
    await visitor.close();
  }
  await captureDemo(page, "03-listing-management.png");
});
