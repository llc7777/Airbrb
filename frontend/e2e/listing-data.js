import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, seedAccount } from "./fixtures.js";

// U.S. Fish and Wildlife Service, public domain.
// https://commons.wikimedia.org/wiki/File:Log_cabin_house.jpg
const cabin = readFileSync(new URL("./assets/cabin.jpg", import.meta.url)).toString("base64");
export const cabinThumbnail = `data:image/jpeg;base64,${cabin}`;
export const availability = { start: "2028-06-01", end: "2028-06-30" };
export const stay = { start: "2028-06-12", end: "2028-06-15" };

export function makeListing(title) {
  return {
    title: `${title} ${randomUUID().slice(0, 6)}`,
    price: 185,
    thumbnail: cabinThumbnail,
    address: {
      street: "14 Example Lane",
      city: "Sydney",
      state: "NSW",
      postcode: "2000",
      country: "Australia",
    },
    metadata: {
      propertyType: "Cabin",
      bathrooms: 1,
      beds: 1,
      bedrooms: [{ beds: 1, type: "Queen" }],
      amenities: [],
    },
  };
}

export async function seedPublishedListing(api, host, listing) {
  const headers = await seedAccount(api, host);
  const create = await api.post("/listings/new", { headers, data: listing });
  expect(create.status()).toBe(200);
  const { listingId } = await create.json();
  expect(listingId).toMatch(/^\d+$/);
  const publish = await api.put(`/listings/publish/${listingId}`, { headers, data: { availability: [availability] } });
  expect(publish.status()).toBe(200);
  return listingId;
}

export async function fillListing(page, listing) {
  await page.getByLabel(/listing title/i).fill(listing.title);
  await page.getByLabel(/price per night/i).fill(String(listing.price));
  await page.getByLabel(/thumbnail \(base64 or url\)/i).fill(listing.thumbnail);
  await page.getByLabel(/property type/i).fill(listing.metadata.propertyType);
  await page.getByLabel(/number of bathrooms/i).fill(String(listing.metadata.bathrooms));
  await page.getByLabel(/number of beds/i).fill(String(listing.metadata.beds));
  await page.getByLabel(/bed type/i).fill(listing.metadata.bedrooms[0].type);
  await page.getByLabel("Street").fill(listing.address.street);
  await page.getByLabel("City").fill(listing.address.city);
  await page.getByLabel("State").fill(listing.address.state);
  await page.getByLabel("Postcode").fill(listing.address.postcode);
  await page.getByLabel("Country").fill(listing.address.country);
}
