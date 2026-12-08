import { closeSync, mkdirSync, openSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

export class AgentError extends Error {}
const minute = 60_000;
const day = 24 * 60 * minute;

function limit(value, max, name, min = 1) {
  const number = value === undefined ? max : Number(value);
  if (!/^\d+$/.test(String(number)) || number < min || number > max || value === "") {
    throw new AgentError(`invalid_${name}`);
  }
  return number;
}

export function readLimits(env) {
  return {
    rpm: limit(env.QA_MAX_RPM, 5, "rpm"),
    rpd: limit(env.QA_MAX_RPD, 20, "rpd"),
    perRun: Math.min(limit(env.QA_MAX_CALLS_PER_RUN, 5, "run_limit"),
      limit(env.QA_REMAINING_REQUESTS, 20, "remaining_requests", 0)),
  };
}

export function openLedger(path, limits, now = Date.now) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  closeSync(openSync(path, "a", 0o600));
  const db = new DatabaseSync(path, { timeout: 5000 });
  db.exec(`PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS attempts (at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS cooldown (id INTEGER PRIMARY KEY, until_ms INTEGER NOT NULL);`);
  const count = db.prepare("SELECT count(*) AS used FROM attempts WHERE at > ?");
  const cooldown = db.prepare("SELECT until_ms FROM cooldown WHERE id = 1");
  const usage = (time) => ({
    minuteUsed: count.get(time - minute).used,
    dayUsed: count.get(time - day).used,
  });

  return {
    reserve() {
      db.exec("BEGIN IMMEDIATE");
      try {
        const time = now();
        const { minuteUsed, dayUsed } = usage(time);
        if ((cooldown.get()?.until_ms ?? 0) > time) throw new AgentError("provider_cooldown");
        if (dayUsed >= limits.rpd) throw new AgentError("daily_budget_exhausted");
        if (minuteUsed >= limits.rpm) throw new AgentError("minute_budget_exhausted");
        db.prepare("DELETE FROM attempts WHERE at <= ?").run(time - day);
        db.prepare("INSERT INTO attempts VALUES (?)").run(time);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    pause(ms) {
      db.prepare(`INSERT INTO cooldown VALUES (1, ?)
        ON CONFLICT(id) DO UPDATE SET until_ms = max(until_ms, excluded.until_ms)`).run(now() + ms);
    },
    remaining() {
      const { minuteUsed, dayUsed } = usage(now());
      return { minute: Math.max(0, limits.rpm - minuteUsed), day: Math.max(0, limits.rpd - dayUsed) };
    },
    close: () => db.close(),
  };
}
