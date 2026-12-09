# Run and reproduce the QA agent

Use Node.js `24.20.0` and npm. Install from the repository root, then enter `frontend`.

```bash
npm --prefix backend ci
npm --prefix frontend ci
cd frontend
npx playwright install chromium
npm run qa:agent:test
npm run qa:agent:demo -- --scenario login
```

The demo launches Vite on `127.0.0.1:13000` and Express on `127.0.0.1:15005` using the existing Playwright web server configuration. These ports must be free. Every phase gets an isolated Express in-memory store and fresh browser contexts. Report screenshots are captured by default. The CI command uses `--no-screenshots` to omit the six report captures while retaining browser assertions and per-case observations.

## Live Claude Opus demo

Set `CLAUDE_API_KEY` in the process environment or in the ignored repository-root `.env`. The live command defaults to Claude Opus 5.5 (`claude-opus-5-5`) through Anthropic's Messages API. Requests contain the reviewed contract or sanitized Playwright evidence. Claude returns structured JSON, which the agent checks against the original local policy before it can affect any test. [Anthropic structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)

```bash
npm run qa:agent:live -- --scenario login
```

| Environment option | Default or bound |
| --- | --- |
| `QA_PROVIDER` | `claude` by default. Set `gemini` explicitly to use Gemini 4 Hydrogen with `GEMINI_API_KEY` or `GOOGLE_API_KEY`. |
| `QA_MAX_RPM` | Up to 5 attempts in any rolling 60 seconds |
| `QA_MAX_RPD` | Up to 20 attempts in any rolling 24 hours |
| `QA_MAX_CALLS_PER_RUN` | Up to 5 attempts in one run |
| `QA_REMAINING_REQUESTS` | Optional lower bound on available attempts for this run. `0` prevents dispatch. |

Both providers share the SQLite ledger at `frontend/.qa-agent/ledger.db`. It records attempts before dispatch, serializes reservations across processes, and survives restarts. The agent can retry a timeout, HTTP 503, or Claude HTTP 529 once within the configured request limits, with up to 30 seconds of in-run waiting for `Retry-After`. A 429 stops the run and records a cooldown. Authentication and model access errors stop the selected provider. Provider limits may also reflect activity from other clients using the same credentials.

## Results and review

The agent prints an ID for each run. Under `frontend/.qa-agent/runs/RUN_ID/`, open `report.html`, `report.md`, and `run.json`. The run stores the original and rerun plans, a locator diff when approved, sanitized observations, and screenshots. Regenerate the reports from the saved run without a model call.

```bash
npm run qa:agent:report -- RUN_ID
npm run qa:agent:report -- RUN_ID --screenshots
npm run qa:agent:approve -- RUN_ID --approve-reviewed
```

The demo exits 0 when the locator repair is verified, the simulated defect still fails, and the controls pass. The original Playwright exit codes and failed case stay visible. Invalid inputs, failed validation, unresolved behavior or provider errors return a nonzero exit. For CI-style reproduction, use `npm run qa:agent:demo -- --scenario login --no-screenshots`. [Policy](HEALING_POLICY.md) · [Measured runs](RESULTS.md)
