import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";

const appURL = "http://127.0.0.1:13000";
const apiURL = "http://127.0.0.1:15005";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  workers: 2,
  forbidOnly: true,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  reporter: [["line"], ["html", { open: "never" }]],
  use: {
    baseURL: appURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    timezoneId: "UTC",
  },
  projects: [{
    name: "chromium",
    use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } },
  }],
  webServer: [
    {
      command: "node src/server.js",
      cwd: fileURLToPath(new URL("../backend", import.meta.url)),
      url: `${apiURL}/listings`,
      env: {
        AIRBRB_PORT: new URL(apiURL).port,
        AIRBRB_HOST: "127.0.0.1",
        AIRBRB_MEMORY_DB: "1",
      },
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: "npm run dev -- --host 127.0.0.1 --port 13000 --strictPort",
      url: appURL,
      env: { VITE_API_URL: apiURL },
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
  metadata: { apiURL },
});
