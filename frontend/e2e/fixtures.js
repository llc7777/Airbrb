import { randomUUID } from "node:crypto";
import { expect, test as base } from "@playwright/test";

export { expect };

export const test = base.extend({
  api: async ({ playwright }, run, testInfo) => {
    const api = await playwright.request.newContext({ baseURL: testInfo.config.metadata.apiURL });
    try {
      await run(api);
    } finally {
      await api.dispose();
    }
  },
});

export function makeAccount(role = "guest") {
  return {
    email: `${role}-${randomUUID().slice(0, 12)}@example.test`,
    name: role === "host" ? "Demo Host" : "Demo Guest",
    password: "Example-QA-Only-42!",
  };
}

export async function seedAccount(api, account) {
  const response = await api.post("/user/auth/register", { data: account });
  expect(response.status()).toBe(200);
  const { token } = await response.json();
  expect(token).toEqual(expect.any(String));
  return { Authorization: `Bearer ${token}` };
}

export function waitForAPI(page, method, path) {
  return page.waitForResponse((response) =>
    response.request().method() === method && new URL(response.url()).pathname === path
  );
}

export async function fillRegistration(page, { email, name, password }) {
  await page.goto("/register");
  await page.getByLabel(/email address/i).fill(email);
  await page.getByLabel(/^name\b/i).fill(name);
  await page.getByLabel(/^password\b/i).fill(password);
  await page.getByLabel(/confirm password/i).fill(password);
}

export async function fillLogin(page, { email, password }) {
  await page.goto("/login");
  await page.getByLabel(/email address/i).fill(email);
  await page.getByLabel(/^password\b/i).fill(password);
}

export async function login(page, account) {
  await fillLogin(page, account);
  await page.getByRole("button", { name: "Login", exact: true }).click();
  await expect(page.getByRole("button", { name: /my hosting$/i })).toBeVisible();
}
