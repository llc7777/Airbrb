import { expect, fillLogin, fillRegistration, login, makeAccount, seedAccount, test, waitForAPI } from "./fixtures.js";
import { captureDemo } from "./demo-capture.js";

test("AUTH-01 registers, logs out, and signs back in", async ({ page }) => {
  const account = makeAccount();
  await fillRegistration(page, account);
  const registration = waitForAPI(page, "POST", "/user/auth/register");
  await page.getByRole("button", { name: "Register", exact: true }).click();
  expect((await registration).status()).toBe(200);
  await expect(page.getByRole("button", { name: /my hosting$/i })).toBeVisible();

  const logout = waitForAPI(page, "POST", "/user/auth/logout");
  await page.getByRole("button", { name: /logout$/i }).click();
  expect((await logout).status()).toBe(200);
  await page.reload();
  await expect(page.getByRole("button", { name: /login$/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /my hosting$/i })).toHaveCount(0);

  await login(page, account);
  await page.getByRole("button", { name: /my hosting$/i }).click();
  await expect(page.getByRole("heading", { name: "My Hosted Listings" })).toBeVisible();
  await captureDemo(page, "01-auth-success.png");
});

test("AUTH-02 rejects an incorrect password without signing in", async ({ page, api }) => {
  const account = makeAccount();
  await seedAccount(api, account);
  await fillLogin(page, { ...account, password: "Wrong-Example-Password" });
  const loginResponse = waitForAPI(page, "POST", "/user/auth/login");
  await page.getByRole("button", { name: "Login", exact: true }).click();
  expect((await loginResponse).status()).toBe(400);
  await expect(page.getByRole("alert")).toContainText("Invalid email or password");
  await expect(page).toHaveURL(/\/login$/);
  await captureDemo(page, "02-auth-negative.png");

  await page.goto("/");
  await expect(page.getByRole("button", { name: /login$/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /my hosting$/i })).toHaveCount(0);
});

test("AUTH-03 rejects a duplicate email and preserves the original login", async ({ page, api }) => {
  const original = makeAccount();
  await seedAccount(api, original);
  await fillRegistration(page, { ...original, name: "Duplicate Guest", password: "Duplicate-Example-42!" });
  const duplicate = waitForAPI(page, "POST", "/user/auth/register");
  await page.getByRole("button", { name: "Register", exact: true }).click();
  const response = await duplicate;
  expect(response.status()).toBe(400);
  expect(await response.json()).toEqual({ error: "Email address already registered" });
  await expect(page.getByRole("alert")).toContainText("Email address already registered");
  await expect(page).toHaveURL(/\/register$/);

  await login(page, original);
});

test("AUTH-04 blocks signed-out access to hosting UI and API", async ({ page, api }) => {
  const response = await api.get("/bookings");
  expect(response.status()).toBe(403);
  expect(await response.json()).toEqual({ error: "Invalid Token" });

  for (const path of ["/listings/new", "/hosted-listings", "/listings/1/edit", "/listings/1/bookings"]) {
    await test.step(`Redirect a signed-out visitor from ${path}`, async () => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByRole("heading", { name: "Login" })).toBeVisible();
    });
  }
});
