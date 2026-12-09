import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { claudeModel, credential, liveProvider, model, sdkOptions } from "../provider.js";
import { mockProvider } from "../mock.js";
import { schemas, validateAnalysis } from "../policy.js";
import { openLedger, readLimits } from "../quota.js";

const limits = readLimits({});
const request = { stage: "design", instructions: "Return JSON", evidence: {}, schema: { type: "object" },
  validate: (value) => {
    assert.deepEqual(value, { accepted: true });
    return value;
  } };

function database(t, close = () => {}) {
  const directory = mkdtempSync(join(tmpdir(), "airbrb-quota-"));
  const path = join(directory, "quota.db");
  t.after(() => {
    close();
    rmSync(path, { force: true });
    rmdirSync(directory);
  });
  return path;
}

test("enforces maxima and a lower remaining-budget override", () => {
  assert.deepEqual(readLimits({ QA_REMAINING_REQUESTS: "0" }), { ...limits, perRun: 0 });
  for (const env of [{ QA_MAX_RPM: "6" }, { QA_MAX_RPD: "21" }, { QA_MAX_CALLS_PER_RUN: "6" }]) {
    assert.throws(() => readLimits(env), /invalid_/);
  }
});

test("blocks the sixth rolling-minute attempt across restarts", (t) => {
  const path = database(t);
  let time = 100_000;
  const ledger = openLedger(path, limits, () => time);
  for (let i = 0; i < 5; i += 1) ledger.reserve();
  ledger.close();
  const reopened = openLedger(path, limits, () => time);
  time += 59_999;
  assert.throws(() => reopened.reserve(), /minute_budget_exhausted/);
  time += 1;
  reopened.reserve();
  assert.deepEqual(reopened.remaining(), { minute: 4, day: 14 });
  reopened.close();
});

test("enforces rolling 24-hour caps even across provider calendar boundaries", (t) => {
  let time = 100_000;
  const ledger = openLedger(database(t), limits, () => time);
  for (let block = 0; block < 4; block += 1) {
    for (let i = 0; i < 5; i += 1) ledger.reserve();
    time += 60_000;
  }
  assert.throws(() => ledger.reserve(), /daily_budget_exhausted/);
  time = 100_000 + 24 * 60 * 60_000;
  ledger.reserve();
  assert.equal(ledger.remaining().day, 4);
  ledger.close();
});

test("serializes reservations between independent Node processes", async (t) => {
  const path = database(t);
  const ledger = openLedger(path, limits, () => 100_000);
  ledger.close();
  const source = `import {openLedger} from ${JSON.stringify(new URL("../quota.js", import.meta.url).href)};
    const ledger = openLedger(process.argv[1], {rpm: 5, rpd: 20}, () => 100000);
    try { for(let i=0;i<3;i++) ledger.reserve(); } catch { process.exitCode = 2; } finally { ledger.close(); }`;
  const codes = await Promise.all(Array.from({ length: 3 }, () => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", source, path], { stdio: "ignore" });
    child.on("error", reject);
    child.on("close", resolve);
  })));
  assert.ok(codes.every((code) => code === 0 || code === 2));
  const read = openLedger(path, limits, () => 100_000);
  assert.equal(read.remaining().minute, 0);
  read.close();
});

test("reads credentials from the injected environment or local file", (t) => {
  const path = database(t);
  assert.throws(() => credential({}, path), /missing_gemini_key/);
  writeFileSync(path, "GEMINI_API_KEY=synthetic-key\n");
  assert.equal(credential({}, path), "synthetic-key");
  assert.equal(credential({ GOOGLE_API_KEY: "synthetic-override" }, path), "synthetic-override");
});

test("Claude credentials come only from the Claude key", (t) => {
  const path = database(t);
  writeFileSync(path, "GEMINI_API_KEY=synthetic-google\n");
  assert.throws(() => credential({ GOOGLE_API_KEY: "synthetic-google" }, path, "claude"), /missing_claude_key/);
  writeFileSync(path, "CLAUDE_API_KEY=synthetic-claude\n");
  assert.equal(credential({}, path, "claude"), "synthetic-claude");
  assert.equal(credential({ CLAUDE_API_KEY: " synthetic-override " }, path, "claude"), "synthetic-override");
});

function provider(t, create, overrides = {}) {
  const path = database(t, () => ledger.close());
  const ledger = openLedger(path, limits, () => 100_000);
  return liveProvider({ key: "synthetic-key", limits, ledger, sdk: { interactions: { create } },
    sleep: async () => {}, ...overrides });
}

function claudeResponse(result, overrides = {}) {
  return Response.json({
    model: claudeModel,
    stop_reason: "end_turn",
    content: [{ type: "thinking", thinking: "opaque-model-thought" }, { type: "text", text: JSON.stringify(result) }],
    ...overrides,
  });
}

test("sends Claude Opus a structured Messages request and validates against the original policy", async (t) => {
  const live = provider(t, () => assert.fail("Gemini dispatched"), { provider: "claude" });
  const analysis = await mockProvider().ask({ stage: "analysis", validate: validateAnalysis });
  const send = t.mock.method(globalThis, "fetch", async (outgoing) => {
    assert.equal(outgoing.url, "https://api.anthropic.com/v1/messages");
    assert.equal(outgoing.method, "POST");
    assert.equal(outgoing.redirect, "error");
    assert.equal(outgoing.headers.get("x-api-key"), "synthetic-key");
    assert.equal(outgoing.headers.get("anthropic-version"), "2023-06-01");
    assert.equal(outgoing.headers.get("x-goog-api-key"), null);
    const body = await outgoing.json();
    assert.equal(body.model, "claude-opus-5-5");
    assert.equal(body.output_config.format.type, "json_schema");
    assert.deepEqual(body.messages, [{ role: "user", content: '{"instructions":"Return JSON","evidence":{}}' }]);
    const { findings } = body.output_config.format.schema.properties;
    assert.equal(findings.minItems, undefined);
    assert.equal(findings.maxItems, undefined);
    assert.equal(findings.description, "Return exactly 2 items.");
    assert.equal(findings.items.additionalProperties, false);
    assert.equal(findings.items.properties.confidence.maximum, undefined);
    assert.equal(findings.items.properties.confidence.description, "Use a number between 0 and 1, inclusive.");
    return claudeResponse(analysis);
  });
  const analysisRequest = { ...request, stage: "analysis", schema: schemas.analysis, validate: validateAnalysis };
  assert.deepEqual(await live.ask(analysisRequest), analysis);
  assert.equal(send.mock.callCount(), 1);
  assert.equal(live.attempts[0].modelVersion, claudeModel);
  assert.equal(live.remaining().day, 19);
  assert.equal(schemas.analysis.properties.findings.minItems, 2);
  assert.doesNotMatch(JSON.stringify(live.attempts), /synthetic-key|opaque-model-thought/);
});

test("a Claude response with locally invalid constraints, incomplete text or another model fails closed", async (t) => {
  const live = provider(t, () => assert.fail("Gemini dispatched"), { provider: "claude" });
  const replies = [
    claudeResponse({ findings: [] }),
    claudeResponse({ accepted: true }, { stop_reason: "max_tokens" }),
    claudeResponse({ accepted: true }, { model: "claude-sonnet-5-5" }),
  ];
  const send = t.mock.method(globalThis, "fetch", async () => replies.shift());
  await assert.rejects(live.ask({ ...request, schema: schemas.analysis, validate: validateAnalysis }), /invalid_output/);
  await assert.rejects(live.ask(request), /invalid_output/);
  await assert.rejects(live.ask(request), /unexpected_model_version/);
  assert.equal(send.mock.callCount(), 3);
});

test("Anthropic overload retries consume the shared quota and honor Retry-After", async (t) => {
  let time = 100_000;
  const ledger = openLedger(database(t, () => ledger.close()), limits, () => time);
  ledger.reserve();
  const replies = [
    Response.json({ error: { type: "overloaded_error", message: "synthetic-key" } },
      { status: 529, headers: { "retry-after": "30" } }),
    claudeResponse({ accepted: true }),
  ];
  const send = t.mock.method(globalThis, "fetch", async () => replies.shift());
  const waits = [];
  const live = liveProvider({ key: "synthetic-key", limits, ledger, provider: "claude", sleep: async (ms) => {
    waits.push(ms);
    assert.throws(() => ledger.reserve(), /provider_cooldown/);
    time += ms;
  } });
  assert.deepEqual(await live.ask(request), { accepted: true });
  assert.deepEqual(waits, [30_000]);
  assert.equal(send.mock.callCount(), 2);
  assert.equal(live.remaining().day, 17);
  assert.deepEqual(live.attempts.map(({ status }) => status), ["http_529", "ok"]);
  assert.equal(live.attempts[0].providerCode, "overloaded_error");
  assert.doesNotMatch(JSON.stringify(live.attempts), /synthetic-key/);
});

test("validates structured responses using the exact model and one SDK attempt", async (t) => {
  const live = provider(t, async (input, options) => {
    assert.equal(input.model, model);
    assert.equal(input.response_format.mime_type, "application/json");
    assert.equal(input.automatic_continuation, false);
    assert.equal(input.store, false);
    assert.equal(options.maxRetries, 0);
    assert.equal(sdkOptions.retryOptions.attempts, 1);
    return { status: "completed", output_text: '{"accepted":true}', model };
  });
  assert.deepEqual(await live.ask(request), { accepted: true });
  assert.equal(live.attempts.length, 1);
  assert.equal(live.remaining().day, 19);
});

test("the real SDK sends one structured POST to the official endpoint through the transport gate", async (t) => {
  const path = database(t, () => ledger.close());
  const ledger = openLedger(path, limits, () => 100_000);
  const send = t.mock.method(globalThis, "fetch", async (request) => {
    assert.equal(request.url, "https://generativelanguage.googleapis.com/v1beta/interactions");
    assert.equal(request.method, "POST");
    assert.equal(request.redirect, "error");
    assert.equal(request.headers.get("x-goog-api-key"), "synthetic-key");
    const body = await request.json();
    assert.equal(body.model, model);
    assert.equal(body.response_format.mime_type, "application/json");
    assert.equal(body.store, false);
    return Response.json({ object: "interaction", id: "synthetic-id", status: "completed", model,
      steps: [{ type: "model_output", content: [{ type: "text", text: '{"accepted":true}' }] }] });
  });
  const live = liveProvider({ key: "synthetic-key", ledger, limits });
  assert.deepEqual(await live.ask(request), { accepted: true });
  assert.equal(send.mock.callCount(), 1);
});

test("counts a bounded 503 retry and keeps credentials outside attempt data", async (t) => {
  let sent = 0;
  const live = provider(t, async () => {
    sent += 1;
    if (sent === 1) throw Object.assign(new Error("synthetic-key"), { status: 503 });
    return { status: "completed", output_text: '{"accepted":true}' };
  });
  await live.ask(request);
  assert.deepEqual(live.attempts.map(({ status }) => status), ["http_503", "ok"]);
  assert.equal(live.remaining().day, 18);
  assert.doesNotMatch(JSON.stringify(live.attempts), /synthetic-key/);
});

test("retries the same stage after Google's 30-second Retry-After using the real SDK", async (t) => {
  let time = 100_000;
  const path = database(t, () => ledger.close());
  const ledger = openLedger(path, limits, () => time);
  let dispatched = 0;
  const waits = [];
  t.mock.method(globalThis, "fetch", async () => {
    dispatched += 1;
    if (dispatched === 1) {
      return Response.json({ error: { code: "service_unavailable", message: "synthetic-key" } }, {
        status: 503, headers: { "retry-after": "30" },
      });
    }
    return Response.json({ object: "interaction", id: "synthetic-id", status: "completed", model,
      steps: [{ type: "model_output", content: [{ type: "text", text: '{"accepted":true}' }] }] });
  });
  const live = liveProvider({ key: "synthetic-key", limits, ledger, sleep: async (ms) => {
    waits.push(ms);
    assert.throws(() => ledger.reserve(), /provider_cooldown/);
    time += ms;
  } });
  assert.deepEqual(await live.ask(request), { accepted: true });
  assert.deepEqual(waits, [30_000]);
  assert.equal(dispatched, 2);
  assert.equal(live.remaining().day, 18);
  assert.equal(live.attempts[0].providerCode, "service_unavailable");
  assert.equal(live.attempts[0].retryAfterMs, 30_000);
  assert.doesNotMatch(JSON.stringify(live.attempts), /synthetic-key/);
});

test("retries a dispatched SDK transport timeout once within the existing caps", async (t) => {
  const path = database(t, () => ledger.close());
  const ledger = openLedger(path, limits, () => 100_000);
  let dispatched = 0;
  t.mock.method(globalThis, "fetch", async () => {
    dispatched += 1;
    if (dispatched === 1) throw new DOMException("synthetic timeout", "TimeoutError");
    return Response.json({ object: "interaction", id: "synthetic-id", status: "completed", model,
      steps: [{ type: "model_output", content: [{ type: "text", text: '{"accepted":true}' }] }] });
  });
  const live = liveProvider({ key: "synthetic-key", limits, ledger, sleep: async (ms) => assert.equal(ms, 1000) });
  assert.deepEqual(await live.ask(request), { accepted: true });
  assert.deepEqual(live.attempts.map(({ status }) => status), ["transport_timeout", "ok"]);
  assert.equal(dispatched, 2);
  assert.equal(live.remaining().day, 18);
});

test("a 503 beyond the in-run wait budget keeps the cooldown without an extra dispatch", async (t) => {
  const headers = new Headers({ "retry-after": "31" });
  const live = provider(t, async () => { throw Object.assign(new Error("503"), { status: 503, headers }); }, {
    sleep: async () => assert.fail("exceeded the in-run wait budget"),
  });
  await assert.rejects(live.ask(request), { message: "http_503" });
  await assert.rejects(live.ask(request), { message: "provider_cooldown" });
  assert.equal(live.attempts.length, 1);
  assert.equal(live.attempts[0].retryAfterMs, 31_000);
});

test("a retry at the run limit reports the original 503 without waiting or dispatching", async (t) => {
  const live = provider(t, async () => { throw Object.assign(new Error("503"), { status: 503 }); }, {
    limits: { ...limits, perRun: 1 }, sleep: async () => assert.fail("waited without run budget"),
  });
  await assert.rejects(live.ask(request), { message: "http_503" });
  assert.equal(live.attempts.length, 1);
});

for (const status of [403, 429]) {
  test(`stops on HTTP ${status} without leaking the provider message`, async (t) => {
    const live = provider(t, async () => { throw Object.assign(new Error("synthetic-key"), { status }); });
    await assert.rejects(live.ask(request), { message: `http_${status}` });
    assert.equal(live.attempts.length, 1);
    if (status === 429) await assert.rejects(live.ask(request), /provider_cooldown/);
  });
}

test("budget exhaustion prevents dispatch and JSON/schema rejection consumes one attempt", async (t) => {
  const live = provider(t, async () => ({ status: "completed", output_text: '{"arbitrary":"secret-output"}' }));
  await assert.rejects(live.ask(request), { message: "invalid_output" });
  assert.equal(live.attempts.length, 1);
  const blocked = provider(t, () => assert.fail("dispatched"), { limits: { ...limits, perRun: 0 } });
  await assert.rejects(blocked.ask(request), /run_budget_exhausted/);
  assert.equal(blocked.attempts.length, 0);
});
