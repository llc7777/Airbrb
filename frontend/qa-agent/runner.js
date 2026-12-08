import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { AgentError } from "./quota.js";
import { control, ids } from "./policy.js";

const execute = promisify(execFile);
const frontend = fileURLToPath(new URL("../", import.meta.url));
const playwright = fileURLToPath(import.meta.resolve("@playwright/test/cli"));
const vitest = fileURLToPath(new URL("../node_modules/vitest/vitest.mjs", import.meta.url));
const inherited = /^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|HOMEDRIVE|HOMEPATH|HOME|USERPROFILE|APPDATA|LOCALAPPDATA|TEMP|TMP|XDG_CACHE_HOME|DISPLAY|PLAYWRIGHT_BROWSERS_PATH)$/i;

async function run(args, extra = {}) {
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => inherited.test(key))),
    ...extra, CI: "true", PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: "1" };
  try {
    return { ...(await execute(process.execPath, args, { cwd: frontend, env, timeout: 65_000,
      maxBuffer: 2_000_000, windowsHide: true })), exit: 0 };
  } catch (error) {
    if (typeof error.code !== "number") throw new AgentError("runner_process_failed");
    return { stdout: error.stdout, exit: error.code };
  }
}

function reportOutput(stdout) {
  // Vite can prefix its JSON reporter with status lines. Only parse the final JSON object.
  const jsonStart = stdout.search(/^\{/m);
  try {
    return JSON.parse(jsonStart >= 0 ? stdout.slice(jsonStart) : stdout);
  } catch {
    throw new AgentError("runner_report_unreadable");
  }
}

function specs(suites) {
  return suites.flatMap((suite) => [...suite.specs, ...specs(suite.suites ?? [])]);
}

export async function browserPhase(root, phase, plan) {
  const directory = join(root, phase);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "plan.json"), JSON.stringify(plan, null, 2));
  const { stdout, exit } = await run([playwright, "test", "--config", "qa-agent/playwright.config.js",
    "--output", join(directory, "playwright")], { AIRBRB_AGENT_PHASE_DIR: directory });
  const json = reportOutput(stdout);
  if (json.errors?.length) throw new AgentError("browser_infrastructure_failure");
  const executed = specs(json.suites ?? []);
  if (executed.length !== 3) throw new AgentError("browser_test_count_mismatch");
  const results = {};
  for (const id of [...ids, control]) {
    const actual = executed.find(({ title }) => title === id)?.tests?.[0]?.results;
    if (actual?.length !== 1) throw new AgentError("browser_attempt_count_mismatch");
    let observation;
    try {
      observation = JSON.parse(await readFile(join(directory, `${id}.json`), "utf8"));
    } catch {
      observation = { id, failure: "infrastructure", status: null };
    }
    const outcome = actual[0].status;
    if (outcome === "timedOut" || outcome === "interrupted") observation.failure = "infrastructure";
    results[id] = { ...observation, outcome, retries: 0, durationMs: actual[0].duration,
      screenshot: observation.screenshot ? `${phase}/${id}.png` : null };
  }
  return { exit, results };
}

export async function relatedRegression(root) {
  const [browser, component] = await Promise.all([
    run([playwright, "test", "--grep", "AUTH-01|AUTH-02|ERR-01", "--reporter=json",
      "--output", join(root, "related-playwright")]),
    run([vitest, "run", "src/__test__/ReviewDialog.test.jsx", "--reporter=json"]),
  ]);
  const browserStats = reportOutput(browser.stdout).stats;
  const componentStats = reportOutput(component.stdout);
  return [
    { suite: "Playwright · AUTH-01, AUTH-02, ERR-01", expected: 3, passed: browserStats.expected,
      failed: browserStats.unexpected, skipped: browserStats.skipped, exit: browser.exit },
    { suite: "Vitest · ReviewDialog", expected: 13, passed: componentStats.numPassedTests,
      failed: componentStats.numFailedTests, skipped: componentStats.numPendingTests, exit: component.exit },
  ];
}
