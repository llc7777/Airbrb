import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const demoDirectory = fileURLToPath(new URL("../test-results/demo/", import.meta.url));

export async function captureDemo(page, filename) {
  if (process.env.AIRBRB_CAPTURE !== "1") return;
  await mkdir(demoDirectory, { recursive: true });
  await page.screenshot({ path: join(demoDirectory, filename), animations: "disabled", caret: "hide" });
}
