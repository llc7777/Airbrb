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
  apiVersion: "v1beta",
  timeout: 25_000,
  retryOptions: Object.freeze({ attempts: 1 }),
});

function retryDelay(header) {
  if (!header) return null;
  const ms = /^\d+(\.\d+)?$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
  return Number.isFinite(ms) ? Math.max(0, ms) : null;
}

export function liveProvider({ key, ledger, limits, sdk, sleep = delay }) {
  if (!key) throw new AgentError("missing_gemini_key");
  const client = sdk ?? new GoogleGenAI({ apiKey: key, vertexai: false, httpOptions: sdkOptions });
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
        const record = { stage, status: "transport_error", ms: 0 };
        attempts.push(record);
        let wait = null;
        let upstream;
        let dispatched = false;
        try {
          const response = await client.models.generateContent({ model, contents, config: {
            responseMimeType: "application/json",
            responseJsonSchema: schema,
            maxOutputTokens: 2048,
            thinkingConfig: { thinkingLevel: "LOW" },
            httpOptions: { fetch: async (url, options) => {
              const expected = `${apiOrigin}/v1beta/models/${model}:generateContent`;
              if (dispatched || String(url) !== expected || options.method !== "POST") {
                throw new AgentError("unexpected_sdk_dispatch");
              }
              dispatched = true;
              upstream = await fetch(url, { ...options, redirect: "error" });
              return upstream;
            } },
          } });
          record.status = "invalid_output";
          if (typeof response.text !== "string" || response.text.length > 16_000) throw new AgentError(record.status);
          const answer = validate(JSON.parse(response.text));
          const version = response.modelVersion;
          if (version && !/^gemini-4-hydrogen(?:[-.][a-z0-9.-]+)?$/i.test(version)) {
            record.status = "unexpected_model_version";
            throw new AgentError(record.status);
          }
          if (version) record.modelVersion = version;
          record.status = "ok";
          return answer;
        } catch (error) {
          if (Number.isInteger(error.status) && error.status >= 400 && error.status <= 599) {
            record.status = `http_${error.status}`;
            wait = retryDelay(upstream?.headers.get("retry-after") ?? error.response?.headers?.get?.("retry-after"));
            if (error.status === 429 && wait !== null) ledger.pause(Math.max(1000, wait));
            if (error.status === 429 && wait === null) ledger.pause(60_000);
            if (error.status === 503 && wait > 3000) ledger.pause(wait);
            if (error.status !== 503 || retry || wait > 3000) throw new AgentError(record.status);
          } else {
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
