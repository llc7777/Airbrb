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

## Live Gemini demo

Set `GEMINI_API_KEY` in the process environment or in the ignored repository-root `.env`. `GOOGLE_API_KEY` is also accepted. The launcher reads only the supported key names and authenticates to the official Gemini Developer Interactions API. It disables interaction storage and automatic continuation. The sole supported model is `gemini-4-hydrogen`. [Google's structured output documentation](https://aistudio.google.com/docs/structured-output)

```bash
npm run qa:agent:live -- --scenario login
```

| Environment option | Default or bound |
| --- | --- |
| `GEMINI_MODEL` | `gemini-4-hydrogen` |
| `QA_MAX_RPM` | Up to 5 attempts in any rolling 60 seconds |
| `QA_MAX_RPD` | Up to 20 attempts in any rolling 24 hours |
| `QA_MAX_CALLS_PER_RUN` | Up to 5 attempts in one run |
| `QA_REMAINING_REQUESTS` | Optional lower bound on available attempts for this run. `0` prevents dispatch. |

The SQLite ledger at `frontend/.qa-agent/ledger.db` serializes reservations across processes in the same checkout. It records an attempt before dispatch and survives restarts. The SDK has one transport attempt per call. The agent honors a surfaced `Retry-After` and can make one bounded retry for a 503. A 429 stops the live run and records a cooldown. Authentication and model access errors stop the run. The ledger covers this checkout's agent usage and cannot account for activity from other clients sharing the Google project.

## Results and review

The agent prints an ID for each run. Under `frontend/.qa-agent/runs/RUN_ID/`, open `report.html`, `report.md`, and `run.json`. The run stores the original and rerun plans, a locator diff when approved, sanitized observations, and screenshots. Regenerate the reports from the saved run without a model call.

```bash
npm run qa:agent:report -- RUN_ID
npm run qa:agent:report -- RUN_ID --screenshots
npm run qa:agent:approve -- RUN_ID --approve-reviewed
```

The demo exits 0 when the locator repair is verified, the simulated defect still fails, and the controls pass. The original Playwright exit codes and failed case stay visible. Invalid inputs, failed validation, unresolved behavior or provider errors return a nonzero exit. For CI-style reproduction, use `npm run qa:agent:demo -- --scenario login --no-screenshots`. [Policy](HEALING_POLICY.md) · [Measured runs](RESULTS.md)
