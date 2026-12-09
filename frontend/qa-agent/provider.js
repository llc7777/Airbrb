import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { parseEnv } from "node:util";
import { GoogleGenAI } from "@google/genai";
import { AgentError } from "./quota.js";

export const model = "gemini-4-hydrogen";
export const apiOrigin = "https://generativelanguage.googleapis.com";
export const claudeModel = "claude-opus-5-5";
const claudeEndpoint = "https://api.anthropic.com/v1/messages";

export function credential(env, filename, provider = "gemini") {
  const readKey = (values) => provider === "claude" ? values?.CLAUDE_API_KEY?.trim() :
    values?.GEMINI_API_KEY?.trim() || values?.GOOGLE_API_KEY?.trim();
  const injected = readKey(env);
  if (injected) return injected;
  let local;
  try {
    local = parseEnv(readFileSync(filename, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw new AgentError("credential_file_unreadable");
  }
  const key = readKey(local);
  if (!key) throw new AgentError(provider === "claude" ? "missing_claude_key" : "missing_gemini_key");
  return key;
}

export const sdkOptions = Object.freeze({
  baseUrl: apiOrigin,
  timeout: 45_000,
  retryOptions: Object.freeze({ attempts: 1 }),
});

const maxRetryWait = 30_000;
const providerCodes = new Set(["service_unavailable", "deadline_exceeded", "rate_limit_exceeded",
  "quota_exceeded", "too_many_requests", "invalid_request", "parameter_unknown", "failed_precondition",
  "authentication", "permission_denied", "payment_required", "model_not_found", "api_error",
  "invalid_request_error", "authentication_error", "permission_error", "not_found_error",
  "request_too_large", "rate_limit_error", "overloaded_error", "billing_error"]);

function retryDelay(header) {
  if (!header) return null;
  const ms = /^\d+(\.\d+)?$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
  return Number.isFinite(ms) ? Math.max(0, Math.ceil(ms)) : null;
}

function claudeSchema(schema) {
  const { properties, items, minimum, maximum, minItems, maxItems, ...format } = schema;
  if (properties) {
    format.properties = Object.fromEntries(Object.entries(properties)
      .map(([key, value]) => [key, claudeSchema(value)]));
  }
  if (items) format.items = claudeSchema(items);
  if (minItems === maxItems && minItems !== undefined) format.description = `Return exactly ${minItems} items.`;
  if (minimum !== undefined) format.description = `Use a number between ${minimum} and ${maximum}, inclusive.`;
  return format;
}

async function askClaude({ key, guardedFetch, schema, contents }) {
  const response = await guardedFetch(claudeEndpoint, {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    signal: AbortSignal.timeout(sdkOptions.timeout),
    body: JSON.stringify({
      model: claudeModel,
      max_tokens: 2048,
      messages: [{ role: "user", content: contents }],
      output_config: { effort: "low", format: { type: "json_schema", schema: claudeSchema(schema) } },
    }),
  });
  const message = await response.json();
  if (!response.ok) throw Object.assign(new AgentError("claude_api_error"), { providerCode: message?.error?.type });
  const text = Array.isArray(message?.content) ? message.content.filter(({ type }) => type === "text") : [];
  return {
    output: message?.stop_reason === "end_turn" && text.length === 1 ? text[0].text : undefined,
    version: message?.model,
  };
}

async function askGemini({ key, sdk, guardedFetch, schema, contents }) {
  const client = sdk ?? new GoogleGenAI({ apiKey: key, vertexai: false, apiVersion: "v1beta",
    httpOptions: { ...structuredClone(sdkOptions), fetch: guardedFetch } });
  const response = await client.interactions.create({ model, input: contents, store: false, automatic_continuation: false,
    response_format: { type: "text", mime_type: "application/json", schema },
    generation_config: { max_output_tokens: 2048, thinking_level: "low" },
  }, { maxRetries: 0, timeout_ms: sdkOptions.timeout });
  return { output: response.status === "completed" ? response.output_text : undefined, version: response.model };
}

export function liveProvider({ key, ledger, limits, provider = "gemini", sdk, sleep = delay }) {
  if (provider !== "claude" && provider !== "gemini") throw new AgentError("unsupported_provider");
  const claude = provider === "claude";
  if (!key) throw new AgentError(claude ? "missing_claude_key" : "missing_gemini_key");
  const endpoint = claude ? claudeEndpoint : `${apiOrigin}/v1beta/interactions`;
  const send = claude ? askClaude : askGemini;
  const attempts = [];
  return {
    model: claude ? claudeModel : model,
    attempts,
    remaining: () => ({ ...ledger.remaining(), run: limits.perRun - attempts.length }),
    async ask({ stage, instructions, evidence, schema, validate }) {
      const contents = JSON.stringify({ instructions, evidence });
      if (Buffer.byteLength(contents) > 12_000) throw new AgentError("payload_too_large");
      for (let retry = 0; retry <= 1; retry += 1) {
        if (attempts.length >= limits.perRun) throw new AgentError("run_budget_exhausted");
        ledger.reserve();
        const start = performance.now();
        const record = { stage, api: claude ? "messages" : "interactions", status: "transport_error",
          dispatched: false, ms: 0 };
        attempts.push(record);
        let retryIn = null;
        let upstream;
        try {
          const guardedFetch = async (url, options) => {
            const request = new Request(url, { ...options, redirect: "error" });
            if (record.dispatched || request.url !== endpoint || request.method !== "POST") {
              throw new AgentError("unexpected_provider_dispatch");
            }
            record.dispatched = true;
            upstream = await fetch(request);
            return upstream;
          };
          const { output, version } = await send({ key, sdk, guardedFetch, schema, contents });
          record.status = "invalid_output";
          if (typeof output !== "string" || output.length > 16_000) {
            throw new AgentError(record.status);
          }
          const answer = validate(JSON.parse(output));
          const versionMatches = claude ? version === claudeModel :
            !version || /^gemini-4-hydrogen(?:[-.][a-z0-9.-]+)?$/i.test(version);
          if (!versionMatches) {
            record.status = "unexpected_model_version";
            throw new AgentError(record.status);
          }
          if (version) record.modelVersion = version;
          record.status = "ok";
          return answer;
        } catch (error) {
          const status = upstream && !upstream.ok ? upstream.status : error.status;
          if (Number.isInteger(status) && status >= 400 && status <= 599) {
            record.status = `http_${status}`;
            const code = error.providerCode ?? error.error?.error?.code ?? error.error?.code;
            if (providerCodes.has(code)) record.providerCode = code;
            const wait = retryDelay(upstream?.headers.get("retry-after") ?? error.headers?.get?.("retry-after") ??
              error.response?.headers?.get?.("retry-after"));
            if (wait !== null) record.retryAfterMs = wait;
            if (status === 429) ledger.pause(Math.max(1000, wait ?? 60_000));
            if (status === 503 || (claude && status === 529)) {
              if (wait > 0) ledger.pause(wait);
              if ((wait ?? 0) <= maxRetryWait) retryIn = Math.max(1000, wait ?? 0);
            }
          } else if (record.dispatched && record.status === "transport_error" &&
              (/timeout/i.test(error.name) || performance.now() - start >= sdkOptions.timeout)) {
            record.status = "transport_timeout";
            retryIn = 1000;
          }
          if (retry || retryIn === null || attempts.length >= limits.perRun) {
            throw new AgentError(record.status);
          }
          const { minute, day } = ledger.remaining();
          if (minute === 0 || day === 0) {
            throw new AgentError(record.status);
          }
        } finally {
          record.ms = Math.round(performance.now() - start);
        }
        await sleep(retryIn);
      }
    },
  };
}
