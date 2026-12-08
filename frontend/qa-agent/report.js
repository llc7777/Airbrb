import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { assertions, control, drift, regression } from "./policy.js";
import { stages } from "./lifecycle.js";

export const sections = ["test-design", "initial-execution", "failure-analysis", "auto-healing", "revalidation", "final-report"];
const fileNames = sections.map((id, index) => `0${index + 1}-${id}.png`);
export const escape = (value) => String(value ?? "—").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]);

function table(head, rows) {
  return `<table><thead><tr>${head.map((name) => `<th>${escape(name)}</th>`).join("")}</tr></thead>
  <tbody>${rows.map((row) => `<tr>${row.map((value) => `<td>${value}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}

function evidenceLink(path) {
  return /^(initial|revalidation)\/QA-LOGIN-(01|02|CONTROL)\.png$/.test(path)
    ? `<a href="${escape(path)}">UI screenshot</a>` : "—";
}

function results(phase = {}) {
  return table(["Case", "Playwright", "Login HTTP", "Home / hosting", "Duration", "Evidence"],
    Object.values(phase.results ?? {}).map((row) => [escape(row.id),
      `<strong class="${row.outcome === "passed" ? "pass" : "fail"}">${escape(row.outcome)}</strong>`,
      escape(row.status), `${row.home ? "yes" : "no"} / ${row.hosting ? "yes" : "no"}`,
      `${escape(row.durationMs)} ms`, evidenceLink(row.screenshot)]));
}

export function metrics(report) {
  const initial = Object.values(report.initial?.results ?? {}).filter(({ id }) => id !== control);
  const rerun = Object.values(report.rerun?.results ?? {}).filter(({ id }) => id !== control);
  return {
    designed: report.plan?.cases.length ?? 0,
    initial: initial.filter(({ outcome }) => outcome === "passed").length,
    initialCount: initial.length,
    rerun: rerun.filter(({ outcome }) => outcome === "passed").length,
    rerunCount: rerun.length,
    repaired: report.verdict?.verified ? 1 : 0,
    retained: report.verdict?.stillFailing ? 1 : 0,
    relatedPassed: (report.related ?? []).reduce((sum, suite) => sum + suite.passed, 0),
    relatedExpected: (report.related ?? []).reduce((sum, suite) => sum + suite.expected, 0),
    attempts: report.apiAttempts?.length ?? 0,
  };
}

function available(report) {
  return [report.plan, report.initial, report.analysis, report.decisions, report.rerun, true].map(Boolean);
}

const styles = `
*{box-sizing:border-box}body{margin:0;background:#f3f6fb;color:#172943;font:16px/1.55 system-ui,sans-serif}
main{max-width:1190px;margin:auto;padding:50px 32px}header{border-bottom:1px solid #d2dbea;padding-bottom:22px;margin-bottom:25px}
.top{display:flex;align-items:center;justify-content:space-between;gap:24px}.mode{border:1px solid #9ccfc8;border-radius:100px;
padding:5px 14px;background:#e0f4f0;color:#0b554d;font-weight:700;font-size:14px}h1{font-size:42px;margin:8px 0;letter-spacing:-.04em}
h2{font-size:28px;margin:0 0 12px;letter-spacing:-.025em}h3{margin:20px 0 5px}p{margin:8px 0 16px}a{color:#145c8b}
nav{display:flex;gap:18px;flex-wrap:wrap;font-size:14px}section{padding:26px 30px;margin:18px 0;background:#fff;
border:1px solid #d8e1ee;border-radius:12px;box-shadow:0 4px 14px #1729430b}.muted{color:#49617b}.summary{margin:10px 0 18px}
table{width:100%;border-collapse:collapse;margin:12px 0 20px;font-size:15px}th{text-align:left;background:#eaf0fa;color:#2e4664}
td,th{padding:10px 12px;border-bottom:1px solid #e4ebf3}.pass{color:#07634f}.fail{color:#9a361a}.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
.tile{padding:12px 16px;border:1px solid #d6e5ee;border-radius:9px;background:#f2f9fb}.tile b{display:block;font-size:26px}
pre{background:#172943;color:#f4fcff;padding:18px;border-radius:8px;overflow:auto;line-height:1.6}
code,pre{font-family:Consolas,monospace}code{overflow-wrap:anywhere}.small{font-size:14px}
@media(max-width:800px){main{padding:24px 14px}section{padding:16px}.tiles{grid-template-columns:repeat(2,1fr)}}`;

const resultCount = (passed, count) => count ? `${passed}/${count} passed` : "not run";

export function render(report, selected) {
  const m = metrics(report);
  const plan = (report.plan?.cases ?? []).map((item) => [escape(item.id), escape(item.requirement),
    escape(item.risk), escape(item.fixture), escape(item.steps.join(" → "))]);
  const analysis = (report.analysis?.findings ?? []).map((item) => [escape(item.evidence), escape(item.classification),
    escape(report.localClasses?.[item.id]), escape(item.confidence), escape(item.alternative)]);
  const initial = report.initial?.results ?? {};
  const related = (report.related ?? []).map((item) => [escape(item.suite), `${escape(item.passed)}/${escape(item.expected)}`,
    escape(item.failed), escape(item.skipped)]);
  const attempts = (report.apiAttempts ?? []).map((entry) => [escape(entry.stage), escape(entry.status), escape(entry.ms)]);
  const tile = (name, value) => `<div class="tile"><b>${escape(value)}</b>${escape(name)}</div>`;
  const content = [
    `<p>The runtime provider returned this schema-checked plan for the reviewed Airbrb login contract.</p>
    ${table(["Case", "Requirement", "Risk", "Fixture", "Approved steps"], plan)}
    <h3>Required assertions</h3><ul>${Object.entries(assertions).map(([id, value]) =>
    `<li><code>${escape(id)}</code> · ${escape(value)}</li>`).join("")}</ul>`,
    `<p>First run · browser process exit ${escape(report.initial?.exit)} · one fresh context per case · zero retries.</p>
    ${results(report.initial)}<p class="muted">The original Login selector runs under a simulated label change.
    A separate test-only interception makes valid credentials receive HTTP 503. The control uses the real API.</p>`,
    `<p>Gemini or mock classifications are checked against the local evidence before any repair.</p>
    ${table(["Evidence", "Provider class", "Local class", "Confidence", "Considered alternative"], analysis)}
    <p><strong>${drift}</strong> · Exact Login matches ${escape(initial[drift]?.form?.old)}.
    Exact Sign in matches ${escape(initial[drift]?.form?.replacement)}.
    Same form submit element ${initial[drift]?.form?.sameSubmit ? "confirmed" : "unverified"}.</p>
    <p><strong>${regression}</strong> · Login response HTTP ${escape(initial[regression]?.status)}.
    Signed-in hosting control visible ${escape(initial[regression]?.hosting)}.</p>`,
    `<p><strong>${drift}</strong> · ${escape(report.decisions?.[drift])}</p>
    <pre>${escape(report.repair?.diff ?? "No accepted diff")}</pre>
    <p><strong>${regression}</strong> · ${escape(report.decisions?.[regression])}. Human review required.</p>
    <p>Only the exact accessible name inside the login form is eligible. The applied plan lives in the run directory.</p>`,
    `<p>Second run · browser process exit ${escape(report.rerun?.exit)} · the simulated defect is retained as a negative control.</p>
    ${results(report.rerun)}<p><strong>Protected plan hash ${report.repair?.check.unchanged ? "unchanged" : "unverified"}</strong>
    <br><code>${escape(report.repair?.check.before)}</code></p>
    ${table(["Related suite", "Passed", "Failed", "Skipped"], related)}`,
    `<p class="summary"><strong>${escape(report.status)}</strong> · ${escape(report.elapsedMs)} ms before screenshot export</p>
    <div class="tiles">${tile("Designed scenarios", m.designed)}${tile("Locator repairs verified", `${m.repaired}/1`)}
    ${tile("Simulated defects kept failing", `${m.retained}/1`)}${tile("Related tests passed", `${m.relatedPassed}/${m.relatedExpected}`)}</div>
    <p>Initial demo cases ${resultCount(m.initial, m.initialCount)}. Revalidation ${resultCount(m.rerun, m.rerunCount)}.
    Clean control ${escape(initial[control]?.outcome)} initially and ${escape(report.rerun?.results?.[control]?.outcome)} on rerun.
    Model review ${report.assessmentAgrees ? "agreed with the rerun" : "unverified"}.</p>
    <h3>Model attempts · ${m.attempts}</h3>${attempts.length ? table(["Stage", "Result", "Latency (ms)"], attempts) : "<p>Offline run. No Gemini API calls.</p>"}
    <p class="small muted">${report.remaining ? `Local ledger remaining · run ${escape(report.remaining.run)} · rolling minute ${escape(report.remaining.minute)} · rolling day ${escape(report.remaining.day)}. Other project callers are outside this ledger.` : "The mock does not touch the request ledger."}</p>
    ${report.blocker ? `<p class="fail">Blocker · ${escape(report.blocker)}</p>` : ""}
    <p class="small"><strong>Disposition</strong> · ${report.verdict?.stillFailing ? "Preserve the simulated login defect and route it for human review." : "Review the incomplete evidence before accepting any result."}</p>`,
  ];
  const completed = available(report);
  const bodies = sections.map((id, index) => `<section id="${id}"><h2>${stages[index]}</h2>${completed[index] ? content[index] :
    "<p>No execution evidence was recorded for this stage.</p>"}</section>`);
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self'">
  <title>Airbrb QA Agent report</title><style>${styles}</style><body><main><header>
  <div class="top"><strong>Airbrb QA Agent</strong><span class="mode">${escape(report.mode === "live" ? "Live Gemini" : "Offline mock")} · ${escape(report.model)}</span></div>
  <h1>${selected ? escape(stages[sections.indexOf(selected)]) : "Login regression report"}</h1>
  <p class="muted">${escape(report.id)} · ${escape(report.started)} · ${escape(report.scope)}</p>
  ${selected ? "" : `<nav aria-label="Workflow stages">${sections.map((id, index) => `<a href="#${id}">${stages[index]}</a>`).join("")}</nav>`}
  </header>${selected ? bodies[sections.indexOf(selected)].replace(/<h2>[^<]+<\/h2>/, "") : bodies.join("")}</main></body></html>`;
}

export function markdown(report) {
  const m = metrics(report);
  return `# Airbrb QA Agent\n\nRun ${escape(report.id)} · ${escape(report.mode)} · ${escape(report.model)}\n\n${escape(report.status)}\n\n` +
    `- Designed ${m.designed} scenarios. Initial ${resultCount(m.initial, m.initialCount)}. Rerun ${resultCount(m.rerun, m.rerunCount)}.\n` +
    `- Verified locator repairs ${m.repaired}/1. Protected simulated defects still failing ${m.retained}/1.\n` +
    `- Related tests ${m.relatedPassed}/${m.relatedExpected} passed. API attempts ${m.attempts}.\n` +
    `- Protected plan hash ${report.repair?.check.unchanged ? "unchanged" : "unverified"}.\n\n` +
    `${report.blocker ? `Blocker ${escape(report.blocker)}\n\n` : ""}[HTML report](report.html) · [Run data](run.json)\n`;
}

export async function writeReport(root, report) {
  await Promise.all([
    writeFile(join(root, "run.json"), `${JSON.stringify(report, null, 2)}\n`),
    writeFile(join(root, "report.html"), render(report)),
    writeFile(join(root, "report.md"), markdown(report)),
  ]);
}

export async function captureReport(root, report) {
  const output = join(root, "screenshots");
  await mkdir(output, { recursive: true });
  const server = createServer((request, response) => {
    const selection = new URL(request.url, "http://127.0.0.1").searchParams.get("stage");
    if (!sections.includes(selection)) { response.writeHead(404).end(); return; }
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(render(report, selection));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  let browser;
  try {
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const completed = available(report);
    for (const [index, stage] of sections.entries()) {
      if (!completed[index]) continue;
      const response = await page.goto(`http://127.0.0.1:${server.address().port}/?stage=${stage}`);
      if (!response.ok() || await page.locator("h1").textContent() !== stages[index]) throw new Error("Report stage unavailable");
      await page.screenshot({ path: join(output, fileNames[index]), animations: "disabled" });
    }
  } finally {
    await browser?.close();
    server.close();
  }
}
