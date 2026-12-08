import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { parseEnv } from "node:util";
import { GoogleGenAI } from "@google/genai";
import { AgentError } from "./quota.js";

export const model = "gemini-4-hydrogen";
export const apiOrigin = "https://generativelanguage.googleapis.com";

export function credential(env, filename) {
  const injected = env.GEMINI_API_KEY || env.GOOGLE_API_KEY;
  if (injected?.trim()) return injected.trim();
  let local;
  try {
    local = parseEnv(readFileSync(filename, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw new AgentError("credential_file_unreadable");
  }
  const key = (local?.GEMINI_API_KEY || local?.GOOGLE_API_KEY)?.trim();
  if (!key) throw new AgentError("missing_gemini_key");
  return key;
}

export const sdkOptions = Object.freeze({
  baseUrl: apiOrigin,
  timeout: 45_000,
  retryOptions: Object.freeze({ attempts: 1 }),
});

function retryDelay(header) {
  if (!header) return null;
  const ms = /^\d+(\.\d+)?$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
  return Number.isFinite(ms) ? Math.max(0, ms) : null;
}

export function liveProvider({ key, ledger, limits, sdk, sleep = delay }) {
  if (!key) throw new AgentError("missing_gemini_key");
  const attempts = [];
  return {
    model,
    attempts,
    remaining: () => ({ ...ledger.remaining(), run: limits.perRun - attempts.length }),
    async ask({ stage, instructions, evidence, schema, validate }) {
      const contents = JSON.stringify({ instructions, evidence });
      if (Buffer.byteLength(contents) > 12_000) throw new AgentError("payload_too_large");
      for (let retry = 0; retry <= 1; retry += 1) {
        if (attempts.length >= limits.perRun) throw new AgentError("run_budget_exhausted");
        ledger.reserve();
        const start = performance.now();
        const record = { stage, api: "interactions", status: "transport_error", dispatched: false, ms: 0 };
        attempts.push(record);
        let wait = null;
        let upstream;
        try {
          const guardedFetch = async (url, options) => {
            const request = new Request(url, { ...options, redirect: "error" });
            if (record.dispatched || request.url !== `${apiOrigin}/v1beta/interactions` || request.method !== "POST") {
              throw new AgentError("unexpected_sdk_dispatch");
            }
            record.dispatched = true;
            upstream = await fetch(request);
            return upstream;
          };
          const client = sdk ?? new GoogleGenAI({ apiKey: key, vertexai: false, apiVersion: "v1beta",
            httpOptions: { ...structuredClone(sdkOptions), fetch: guardedFetch } });
          const response = await client.interactions.create({ model, input: contents, store: false, automatic_continuation: false,
            response_format: { type: "text", mime_type: "application/json", schema },
            generation_config: { max_output_tokens: 2048, thinking_level: "low" },
          }, { maxRetries: 0, timeout_ms: sdkOptions.timeout });
          record.status = "invalid_output";
          const output = response.output_text;
          if (response.status !== "completed" || typeof output !== "string" || output.length > 16_000) {
            throw new AgentError(record.status);
          }
          const answer = validate(JSON.parse(output));
          const version = response.model;
          if (version && !/^gemini-4-hydrogen(?:[-.][a-z0-9.-]+)?$/i.test(version)) {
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
            wait = retryDelay(upstream?.headers.get("retry-after") ?? error.response?.headers?.get?.("retry-after"));
            if (status === 429) ledger.pause(Math.max(1000, wait ?? 60_000));
            if (status === 503 && wait > 3000) ledger.pause(wait);
            if (status !== 503 || retry || wait > 3000) throw new AgentError(record.status);
          } else {
            if (record.dispatched && record.status === "transport_error" &&
                (/timeout/i.test(error.name) || performance.now() - start >= sdkOptions.timeout)) {
              record.status = "transport_timeout";
            }
            throw new AgentError(record.status);
          }
        } finally {
          record.ms = Math.round(performance.now() - start);
        }
        await sleep(Math.max(1000, wait));
      }
    },
  };
}
