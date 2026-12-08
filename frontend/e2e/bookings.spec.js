import { expect, login, makeAccount, seedAccount, test, waitForAPI } from "./fixtures.js";
import { makeListing, seedPublishedListing, stay } from "./listing-data.js";
import { captureDemo } from "./demo-capture.js";

async function openBooking(page, checkOut) {
  await page.getByRole("button", { name: "Book Now" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Check-in Date").fill(stay.start);
  await dialog.getByLabel("Check-out Date").fill(checkOut);
  return dialog;
}

for (const [boundary, checkOut] of [["same-day", stay.start], ["reversed", "2028-06-11"]]) {
  test(`BOOK-01 rejects a ${boundary} date range before sending a booking`, async ({ page, api }) => {
    const listing = makeListing("Booking Boundary Cabin");
    const listingId = await seedPublishedListing(api, makeAccount("host"), listing);
    const guest = makeAccount();
    const headers = await seedAccount(api, guest);
    await login(page, guest);
    await page.goto(`/listings/${listingId}`);

    const requests = [];
    page.on("request", (request) => {
      if (request.method() === "POST" && new URL(request.url()).pathname === `/bookings/new/${listingId}`) {
        requests.push(request);
      }
    });
    const dialog = await openBooking(page, checkOut);
    await dialog.getByRole("button", { name: "Confirm Booking" }).click();
    await expect(page.getByText("End date must be after start date", { exact: true })).toBeVisible();
    await expect(dialog).toBeVisible();

    const response = await api.get("/bookings", { headers });
    expect(response.status()).toBe(200);
    const { bookings } = await response.json();
    expect(bookings.filter((booking) => booking.owner === guest.email)).toEqual([]);
    expect(requests).toHaveLength(0);
  });
}

for (const [action, status] of [["Accept", "accepted"], ["Decline", "declined"]]) {
  test(`BOOK-02 shows the ${status} request in separate host and guest sessions`, async ({ page, api, browser, baseURL }) => {
    const host = makeAccount("host");
    const guest = makeAccount();
    const listing = makeListing("Brookside Cabin");
    const listingId = await seedPublishedListing(api, host, listing);
    await seedAccount(api, guest);
    await login(page, guest);
    await page.goto(`/listings/${listingId}`);

    const dialog = await openBooking(page, stay.end);
    const total = `$${listing.price * 3}`;
    await expect(dialog.getByText("Nights: 3", { exact: true })).toBeVisible();
    await expect(dialog.getByText(`Total: ${total}`, { exact: true })).toBeVisible();
    const request = waitForAPI(page, "POST", `/bookings/new/${listingId}`);
    await dialog.getByRole("button", { name: "Confirm Booking" }).click();
    const created = await request;
    expect(created.status()).toBe(200);
    const { bookingId } = await created.json();
    await expect(page.getByText("pending", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Leave a Review" })).toHaveCount(0);

    const hostContext = await browser.newContext({ baseURL });
    try {
      const hostPage = await hostContext.newPage();
      await login(hostPage, host);
      await hostPage.getByRole("button", { name: /my hosting$/i }).click();
      await hostPage.getByRole("button", { name: "Manage Bookings" }).click();
      const bookingRow = hostPage.getByRole("row").filter({ hasText: guest.email });
      await expect(bookingRow.getByRole("cell", { name: total, exact: true })).toBeVisible();
      const decision = waitForAPI(hostPage, "PUT", `/bookings/${action.toLowerCase()}/${bookingId}`);
      await bookingRow.getByRole("button", { name: action, exact: true }).click();
      expect((await decision).status()).toBe(200);
      await expect(bookingRow.getByRole("cell", { name: status, exact: true })).toBeVisible();
      await expect(hostPage.getByRole("heading", { name: "Pending Booking Requests (0)" })).toBeVisible();

      await page.reload();
      await expect(page.getByRole("heading", { name: "Your Booking(s)" })).toBeVisible();
      await expect(page.getByText(status, { exact: true })).toBeVisible();
      await expect(page.getByText(`${stay.start} to ${stay.end}`, { exact: true })).toBeVisible();
      await expect(page.getByText(`Total: ${total}`, { exact: true })).toBeVisible();

      const leaveReview = page.getByRole("button", { name: "Leave a Review" });
      if (status === "accepted") {
        await expect(leaveReview).toBeVisible();
        await captureDemo(page, "04-booking-workflow.png");
        await test.step("REV-01 submits a review for the accepted booking", async () => {
          await leaveReview.click();
          const review = page.getByRole("dialog");
          const rating = review.getByRole("radio", { name: "5 Stars" });
          await rating.press("Space");
          await expect(rating).toBeChecked();
          const comment = "Quiet cabin and a smooth check-in.";
          await review.getByLabel(/comment/i).fill(comment);
          const submission = waitForAPI(page, "PUT", `/listings/${listingId}/review/${bookingId}`);
          await review.getByRole("button", { name: "Submit Review" }).click();
          expect((await submission).status()).toBe(200);
          await expect(page.getByRole("alert")).toContainText("Review submitted successfully!");
          await expect(page.getByRole("heading", { name: "Reviews (1)" })).toBeVisible();
          await page.reload();
          await expect(page.getByText(comment, { exact: true })).toBeVisible();
        });
      } else {
        await expect(leaveReview).toHaveCount(0);
      }
    } finally {
      await hostContext.close();
    }
  });
}
