import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, makeAccount, seedAccount, test } from "../../e2e/fixtures.js";
import { control, drift, originalName, regression, renamedName } from "../policy.js";

const directory = process.env.AIRBRB_AGENT_PHASE_DIR;
const plan = JSON.parse(readFileSync(join(directory, "plan.json"), "utf8"));
const cases = [...plan.cases, { id: control, locator: { name: originalName } }];

for (const item of cases) {
  test(item.id, async ({ page, api, baseURL }, info) => {
    const apiURL = info.config.metadata.apiURL;
    const loginURL = `${apiURL}/user/auth/login`;
    const observation = { id: item.id, form: {}, status: null, home: false, hosting: false,
      failure: "infrastructure", consoleErrors: 0, loginRequests: 0 };
    const start = Date.now();
    const account = makeAccount();

    await page.route("**/*", (route) => {
      const origin = new URL(route.request().url()).origin;
      return origin === baseURL || origin === apiURL ? route.continue() : route.abort();
    });
    page.on("console", (message) => { if (message.type() === "error") observation.consoleErrors += 1; });
    page.on("request", (request) => {
      if (request.url() === loginURL && request.method() === "POST") observation.loginRequests += 1;
    });
    if (item.id === regression) {
      await page.route(loginURL, (route) => route.request().method() === "POST"
        ? route.fulfill({ status: 503, json: { error: "Simulated login service failure" },
          headers: { "Access-Control-Allow-Origin": baseURL } })
        : route.fallback());
    }

    try {
      await seedAccount(api, account);
      await page.goto("/login");
      await expect(page.getByRole("heading", { name: "Login", exact: true })).toBeVisible();
      await page.getByLabel(/email address/i).fill(account.email);
      await page.getByLabel(/^password\b/i).fill(account.password);

      const form = page.locator("form");
      const submit = form.locator('button[type="submit"]');
      await expect(submit).toHaveCount(1);
      const button = (name) => form.getByRole("button", { name, exact: true });
      await expect(button(originalName)).toHaveCount(1);
      if (item.id === drift) {
        observation.form.sameSubmit = await submit.evaluate((node, name) => {
          const label = Array.from(node.childNodes).find((child) => child.nodeType === Node.TEXT_NODE &&
            child.textContent.trim() === "Login");
          if (!label) return false;
          const owner = node.form;
          label.textContent = name;
          return owner !== null && node.form === owner && node.type === "submit" && node.isConnected;
        }, renamedName);
        expect(observation.form.sameSubmit).toBe(true);
      }
      Object.assign(observation.form, {
        old: await button(originalName).count(), replacement: await button(renamedName).count(),
        submitCount: await submit.count(), matched: await button(item.locator.name).count(),
      });
      observation.failure = "locator";
      await expect(button(item.locator.name)).toHaveCount(1, { timeout: 900 });
      observation.failure = "timeout";
      const response = page.waitForResponse((entry) => entry.url() === loginURL &&
        entry.request().method() === "POST", { timeout: 4000 });
      const [actual] = await Promise.all([response, button(item.locator.name).click()]);
      observation.status = actual.status();
      observation.failure = "assertion";
      await expect.poll(async () => {
        observation.home = new URL(page.url()).pathname === "/";
        observation.hosting = await page.getByRole("button", { name: /my hosting$/i }).isVisible();
        return { status: observation.status, home: observation.home, hosting: observation.hosting };
      }, { timeout: 2400 }).toEqual({ status: 200, home: true, hosting: true });
      observation.failure = null;
    } finally {
      observation.ms = Date.now() - start;
      const screenshot = `${item.id}.png`;
      try {
        await page.screenshot({ path: join(directory, screenshot), animations: "disabled", caret: "hide" });
        observation.screenshot = screenshot;
      } finally {
        await writeFile(join(directory, `${item.id}.json`), JSON.stringify(observation));
      }
    }
  });
}
