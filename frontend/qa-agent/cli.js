import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { lifecycle } from "./lifecycle.js";
import { mockProvider } from "./mock.js";
import { applyRepair, assertionIds, classify, control, drift, originalName, renamedName, validateDesign } from "./policy.js";
import { credential, liveProvider, model } from "./provider.js";
import { AgentError, openLedger, readLimits } from "./quota.js";
import { captureReport, writeReport } from "./report.js";

const home = fileURLToPath(new URL("../.qa-agent/", import.meta.url));
const keyFile = new URL("../../.env", import.meta.url);

function rootFor(id) {
  if (!/^(live|mock)-\d{8}T\d{6}-[a-f0-9]{8}$/.test(id ?? "")) throw new AgentError("invalid_run_id");
  return join(home, "runs", id);
}

async function saved(id) {
  const root = rootFor(id);
  const record = JSON.parse(await readFile(join(root, "run.json"), "utf8"));
  if (record.id !== id || record.version !== 1) throw new AgentError("invalid_saved_run");
  return { root, record };
}

function approvedPlan(record) {
  if (!record.verdict?.verified) throw new AgentError("approval_requires_verified_repair");
  const original = validateDesign({ cases: record.plan.cases.map(({ locator: _locator, ...item }) => item) });
  const results = record.initial.results;
  const proposal = { id: drift, step: "clickFormSubmit", role: "button", from: originalName, to: renamedName,
    assertions: assertionIds };
  const checked = applyRepair(original, proposal, classify(results[drift], results[control]),
    record.analysis.findings.find(({ id }) => id === drift)?.classification);
  if (!isDeepStrictEqual(checked.plan, record.repair.plan) || !isDeepStrictEqual(checked.check, record.repair.check)) {
    throw new AgentError("approval_integrity_failed");
  }
  return checked.plan;
}

async function main([command, ...args]) {
  if (command === "report") {
    if (args.length < 1 || args.length > 2 || (args.length === 2 && args[1] !== "--screenshots")) {
      throw new AgentError("usage: report RUN_ID [--screenshots]");
    }
    const { root, record } = await saved(args[0]);
    await writeReport(root, record);
    if (args[1] === "--screenshots") await captureReport(root, record);
    console.log(join(root, "report.html"));
    return;
  }
  if (command === "approve") {
    if (args.length !== 2 || args[1] !== "--approve-reviewed") throw new AgentError("usage: approve RUN_ID --approve-reviewed");
    const { root, record } = await saved(args[0]);
    await writeFile(join(root, "approved-plan.json"), `${JSON.stringify(approvedPlan(record), null, 2)}\n`, { flag: "wx" });
    console.log("Reviewed generated plan saved. Existing sources stay outside runtime writes.");
    return;
  }
  if (command !== "demo" && command !== "live") throw new AgentError("usage: demo|live [--scenario login] [--no-screenshots]");
  const screenshots = !args.includes("--no-screenshots");
  const selector = args.filter((arg) => arg !== "--no-screenshots");
  if (selector.length && (selector.length !== 2 || selector[0] !== "--scenario" || selector[1] !== "login")) {
    throw new AgentError("unsupported_scenario");
  }
  const mode = command === "live" ? "live" : "mock";
  const timestamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, "");
  const id = `${mode}-${timestamp}-${randomUUID().slice(0, 8)}`;
  const root = rootFor(id);
  let ledger;
  try {
    let provider = mockProvider();
    if (mode === "live") {
      const selected = process.env.QA_PROVIDER ?? "claude";
      if (selected !== "claude" && selected !== "gemini") throw new AgentError("unsupported_provider");
      if (selected === "gemini" && process.env.GEMINI_MODEL && process.env.GEMINI_MODEL !== model) {
        throw new AgentError("unsupported_gemini_model");
      }
      const key = credential(process.env, keyFile, selected);
      const limits = readLimits(process.env);
      ledger = openLedger(join(home, "ledger.db"), limits);
      provider = liveProvider({ key, ledger, limits, provider: selected });
    }
    console.log(`Run ${id}`);
    const { exit, record } = await lifecycle({ mode, id, root, provider, persist: writeReport,
      onStage: (stage) => console.log(stage) });
    if (screenshots) await captureReport(root, record);
    console.log(`${record.status}. API attempts ${record.apiAttempts.length}.`);
    if (record.blocker) console.log(`Blocker ${record.blocker}`);
    console.log(join(root, "report.html"));
    process.exitCode = exit;
  } finally {
    ledger?.close();
  }
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof AgentError ? error.message : "qa_agent_local_error");
  process.exitCode = 1;
}
