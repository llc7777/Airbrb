import assert from "node:assert/strict";
import { mkdtempSync, rmdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { lifecycle, stages, transitions } from "../lifecycle.js";
import { mockProvider } from "../mock.js";
import { applyRepair, assess, classify, control, drift, integrity, regression, validateAnalysis, validateDesign } from "../policy.js";
import { markdown, metrics, render } from "../report.js";

const design = () => mockProvider().ask({ stage: "design", validate: (input) => input });
const proposal = () => mockProvider().ask({ stage: "healing", validate: (input) => input });
const healthy = { outcome: "passed", form: { old: 1 }, status: 200, home: true, hosting: true };
const missing = { outcome: "failed", form: { sameSubmit: true, old: 0, replacement: 1, submitCount: 1 },
  failure: "locator", status: null, loginRequests: 0 };
const defect = { outcome: "failed", failure: "assertion", form: { matched: 1 }, status: 503, home: false, hosting: false, loginRequests: 1 };
const initial = { [drift]: { ...missing, id: drift }, [regression]: { ...defect, id: regression }, [control]: { ...healthy, id: control } };
const rerun = { ...initial, [drift]: { ...healthy, id: drift } };
const related = [3, 13].map((expected) => ({ expected, passed: expected, failed: 0, skipped: 0, exit: 0 }));

test("enforces stage order and prevents duplicate transitions", () => {
  const machine = transitions();
  assert.throws(() => machine.enter(stages[1]), /invalid_stage_transition/);
  machine.enter(stages[0]);
  assert.throws(() => machine.enter(stages[0]), /invalid_stage_transition/);
  assert.deepEqual(machine.history.map(({ stage }) => stage), [stages[0]]);
});

test("design accepts two approved plans with a pinned login selector", async () => {
  const plan = validateDesign(await design());
  assert.equal(plan.cases.length, 2);
  assert.ok(plan.cases.every(({ locator }) => locator.name === "Login" && locator.exact));
});

test("design rejects arbitrary actions, destinations, duplicated cases and weakened oracles", async () => {
  for (const change of [
    ({ cases }) => { cases[0].steps[1] = "executeShell"; },
    ({ cases }) => { cases[0].url = "https://example.test"; },
    ({ cases }) => { cases[0].steps.reverse(); },
    ({ cases }) => { cases[0].id = cases[1].id; },
    ({ cases }) => { cases[0].assertions[0] = cases[0].assertions[1]; },
  ]) {
    const input = await design();
    change(input);
    assert.throws(() => validateDesign(input), /rejected/);
  }
  assert.throws(() => validateDesign({ malformed: true }), /rejected/);
});

test("rejects a provider classification citing the other case", async () => {
  const analysis = await mockProvider().ask({ stage: "analysis", validate: (input) => input });
  analysis.findings[0].evidence = analysis.findings[1].evidence;
  assert.throws(() => validateAnalysis(analysis), /analysis_evidence_rejected/);
});

test("classifies locator drift and product failures and blocks insufficient evidence", () => {
  assert.equal(classify(missing, healthy), "locator_drift");
  assert.equal(classify(defect, healthy), "product_defect");
  assert.equal(classify({ ...missing, failure: "timeout" }, healthy), "flaky_or_inconclusive");
  assert.equal(classify({ ...missing, failure: "infrastructure" }, healthy), "environment_failure");
  assert.equal(classify({ ...missing, form: { ...missing.form, replacement: 2 } }, healthy), "unknown");
  assert.equal(classify({ ...defect, status: 401 }, healthy), "unknown");
  assert.equal(classify(missing, defect), "environment_failure");
});

test("applies exactly one locator change without altering the input or protected hash", async () => {
  const original = validateDesign(await design());
  const before = structuredClone(original);
  const patch = applyRepair(original, await proposal(), "locator_drift", "locator_drift");
  assert.equal(patch.plan.cases[0].locator.name, "Sign in");
  assert.deepEqual(original, before);
  assert.deepEqual(patch.plan.cases[1], before.cases[1]);
  assert.equal(patch.check.unchanged, true);
  assert.match(patch.diff, /\+ getByRole.*Sign in/);
  patch.plan.cases[0].assertions.pop();
  assert.equal(integrity(before, patch.plan).unchanged, false);
});

test("rejects repair payloads containing weak assertions, file writes, shell commands, skip or force", async () => {
  const original = validateDesign(await design());
  const valid = await proposal();
  for (const addition of [
    { assertions: [] }, { to: ".MuiButton-root" }, { id: regression }, { force: true }, { skip: true },
    { shell: "whoami" }, { path: "../src/App.jsx" }, { steps: [] }, { url: "https://example.test" },
  ]) assert.throws(() => applyRepair(original, { ...valid, ...addition }, "locator_drift", "locator_drift"), /rejected/);
  for (const classification of ["unknown", "product_defect", "environment_failure", "flaky_or_inconclusive"]) {
    assert.throws(() => applyRepair(original, valid, classification, "locator_drift"), /repair_policy_blocked/);
  }
  assert.throws(() => applyRepair(original, valid, "locator_drift", "unknown"), /repair_policy_blocked/);
});

test("revalidation requires a passing repair, a still-failing defect and clean controls", () => {
  const repair = { check: { unchanged: true } };
  assert.equal(assess(initial, rerun, repair, related).complete, true);
  assert.equal(assess(initial, { ...rerun, [regression]: healthy }, repair, related).complete, false);
  assert.equal(assess(initial, { ...rerun, [drift]: missing }, repair, related).complete, false);
  assert.equal(assess(initial, rerun, repair, []).complete, false);
  assert.equal(assess(initial, rerun, { check: { unchanged: false } }, related).complete, false);
});

function tempRun(t) {
  const root = mkdtempSync(join(tmpdir(), "airbrb-agent-unit-"));
  t.after(() => {
    rmSync(join(root, "locator.diff"), { force: true });
    rmdirSync(root);
  });
  return root;
}

test("completes all six stages offline and preserves the negative control", async (t) => {
  const { exit, record } = await lifecycle({ root: tempRun(t), mode: "mock", id: "unit", provider: mockProvider(),
    execute: async (_root, stage) => ({ exit: 1, results: stage === "initial" ? initial : rerun }), regress: async () => related });
  assert.equal(exit, 0);
  assert.deepEqual(record.stages.map(({ stage }) => stage), stages);
  assert.ok(record.stages.every(({ state }) => state === "done"));
  assert.equal(record.apiAttempts.length, 0);
  assert.equal(record.rerun.results[regression].outcome, "failed");
  assert.equal(metrics(record).relatedPassed, 16);
  assert.match(markdown(record), /Rerun 1\/2 passed/);
  assert.match(render(record, "final-report"), /Completed with expected simulated failure/);
});

test("returns a partial local report when planning or the provider is blocked", async (t) => {
  let persisted = false;
  const { exit, record } = await lifecycle({ root: tempRun(t), mode: "mock", id: "unit",
    provider: { ...mockProvider(), ask: async () => { throw new Error("secret-output"); } },
    persist: async () => { persisted = true; } });
  assert.equal(exit, 1);
  assert.equal(record.stages[0].state, "failed");
  assert.equal(record.partialReport, true);
  assert.equal(persisted, true);
  assert.doesNotMatch(JSON.stringify(record), /secret-output/);
  assert.doesNotMatch(render(record, "failure-analysis"), /A login request reached/);
});

test("rendering escapes HTML and disallows arbitrary screenshot URLs", () => {
  const html = render({ id: "<script>alert(1)</script>", model: "<img>", initial: { results: {
    [drift]: { id: drift, outcome: "failed", screenshot: "javascript:alert(1)" },
    [regression]: { id: regression, outcome: "failed", screenshot: `initial/${regression}.png` },
  } } });
  assert.doesNotMatch(html, /<script>|javascript:/);
  assert.match(html, /&lt;script&gt;alert/);
  assert.match(html, /href="initial\/QA-LOGIN-02\.png"/);
});
