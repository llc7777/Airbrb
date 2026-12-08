import { defineConfig } from "@playwright/test";
import base from "../playwright.config.js";

export default defineConfig({
  ...base,
  testDir: "./browser",
  testMatch: "**/*.pw.js",
  reporter: "json",
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 15_000,
  globalTimeout: 50_000,
  use: { ...base.use, trace: "off", screenshot: "off" },
  projects: base.projects.map((project) => ({ ...project,
    use: { ...project.use, viewport: { width: 1440, height: 900 } },
  })),
});
