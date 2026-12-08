import { spawnSync } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, expect } from "@playwright/test";
import { demoDirectory } from "../e2e/demo-capture.js";

const playwrightCLI = fileURLToPath(import.meta.resolve("@playwright/test/cli"));
const run = spawnSync(process.execPath, [playwrightCLI, "test"], {
  env: { ...process.env, AIRBRB_CAPTURE: "1" },
  stdio: "inherit",
});
if (run.error) throw run.error;
if (run.status !== 0) process.exit(run.status ?? 1);

const report = await readFile(new URL("../playwright-report/index.html", import.meta.url));
const server = createServer((_request, response) => {
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  response.end(report);
});
server.listen(0, "127.0.0.1");
await once(server, "listening");

let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await expect(page.getByText(/^AUTH-01 registers/)).toBeVisible();
  await expect(page.getByText(/^ERR-01 keeps/)).toBeVisible();
  await page.screenshot({ path: join(demoDirectory, "06-playwright-report.png"), animations: "disabled" });
  console.log(`Demo screenshots saved to ${demoDirectory}`);
} finally {
  await browser?.close();
  server.close();
}
