# QA agent verification results

Verified locally on **10 December 2026 (KST)** on Windows 11 with Node.js `24.20.0` and Playwright `1.65.2`. Run identifiers and report timestamps use UTC. [Six-stage walkthrough](README.md)

## Completed live Claude Opus 5.5 demo

Run `live-20261209T155954-2e6688ca` completed all six stages with exit `0` in **34.900 seconds** before screenshot export. Anthropic's Messages API returned valid structured output on all **4/4** calls with model ID `claude-opus-5-5`. Playwright ran against local Airbrb and used its Express API for the healthy and repaired login paths. [Sanitized run JSON](evidence/claude-opus-run.json) · [Final report screenshot](../images/qa-agent/claude-opus/06-final-report.png)

| Demo case | Initial execution | Revalidation |
| --- | --- | --- |
| `QA-LOGIN-01` | Failed. The original Login locator found zero matches and sent no login request. | Passed after `Login` changed to `Sign in` in the disposable test plan. HTTP 200, navigation, and the signed-in control passed. |
| `QA-LOGIN-02` | Failed. The original control submitted once and received an injected HTTP 503. | Still failed with HTTP 503 and the signed-out UI. Healing was blocked. |
| `QA-LOGIN-CONTROL` | Passed against the local Express API. | Passed again. |

The repair preserved the SHA-256 digest of the protected plan. The demo improved from **0/2 to 1/2** passing cases and preserved **1/1** simulated product failures. An additional **16/16** checks passed across three existing Playwright cases and 13 Vitest cases. The two browser demo subprocesses each exited `1` because of the recorded simulated failures. The agent recorded completion only after its local checks and Opus's assessment agreed. [Applied diff](evidence/claude-opus-locator.diff) · [Revalidation screenshot](../images/qa-agent/claude-opus/05-revalidation.png)

| Messages API call | Result | Latency |
| --- | --- | --- |
| Test design | Validated two cases | 4,215 ms |
| Failure analysis | Correctly classified both controlled failures | 2,948 ms |
| Auto-healing | Proposed the approved exact-name change | 3,371 ms |
| Revalidation | Agreed with the local rerun result | 2,913 ms |

The shared local ledger recorded one rolling-minute slot, zero rolling-day slots, and one current-run slot remaining when the run ended. Six report views and three app screenshots were captured in Chromium at 1440×900. Form screenshots use synthetic test accounts. [Reproduction and limits](REPRODUCTION.md) · [Live screenshot gallery](README.md)

## Completed offline demo

Run `mock-20261208T155842-047b4980` used the deterministic mock for all four model stages and made zero model API requests. The browser stages ran on the real local Airbrb app and Express API. Only the simulated login 503 response was intercepted. The workflow took **20.584 seconds** before screenshot export. [Sanitized run JSON](evidence/run.json) · [Applied diff](evidence/locator.diff)

| Case | Initial run | Revalidation | Result |
| --- | --- | --- | --- |
| `QA-LOGIN-01` | Failed. Exact Login found zero matches and sent zero login requests. | Passed. The same submit button named Sign in produced HTTP 200, navigation to `/`, and visible My Hosting. | One locator-only repair verified. |
| `QA-LOGIN-02` | Failed. One valid login submit received the simulated HTTP 503. | Failed with the same 503 and signed-out state. | Repair blocked. Keep the case as a simulated defect. |
| `QA-LOGIN-CONTROL` | Passed with the normal login form and real backend. | Passed again. | Healthy control confirmed in both phases. |

The orchestrator returned `0` for the completed experiment. The initial and revalidation Playwright subprocesses both returned `1` and recorded the deliberate failures. The protected plan digest before and after repair was `9dff3ed18248c75bf3c085d2fe53539cc15827d3ccbf4b6d6b510dce2cf6def0`. All **16/16** related tests passed, including three existing Playwright cases and 13 review dialog cases. [Run data](evidence/run.json)

The offline run's original 1440×900 captures are retained as evidence of the local workflow. [Offline report screenshot](../images/qa-agent/06-final-report.png)

## Earlier Gemini 4 Hydrogen attempts

These three archived runs dispatched four requests to the Gemini Developer API. Each stopped in Test Design with exit `1`. The first run used `generateContent`. The two later runs used the Gen AI SDK Interactions endpoint for `gemini-4-hydrogen`. [Archived Gemini status screenshot](../images/qa-agent/10-live-api-status.png)

| Run | Endpoint | Attempts and observed outcome | Evidence |
| --- | --- | --- | --- |
| `live-20261208T155222-a7bc2170` | `generateContent` | 2 × HTTP 503 at 3,906 ms and 1,185 ms | [Saved run](evidence/live-generate-content.json) |
| `live-20261208T155712-92b4cad5` | Interactions | 1 transport failure at the 25-second deadline, 25,015 ms | [Saved run](evidence/live-interactions-timeout.json) |
| `live-20261208T155942-a110fa1f` | Interactions | 1 × HTTP 503 at 3,897 ms with the final timeout configuration | [Saved run](evidence/live-interactions-503.json) |

On a later Hydrogen run, test design succeeded after a 30-second retry and Chromium executed the scenarios. Both failure analysis attempts returned HTTP 503, so that run stopped before healing.

## Regression and reproducibility checks

| Command | Result |
| --- | --- |
| `npm ci --no-audit --no-fund` in `frontend` | Previously verified with the same lockfile. |
| `npm run lint` in `frontend` and `backend` | Exit 0 for each package. |
| `npm run build` in `frontend` | Exit 0. The existing large-chunk warning appeared. |
| `npm test -- --run` in `frontend` | 32 passed, 0 failed, 0 skipped. |
| `npm test -- --runInBand` in `backend` | 79 passed, 0 failed, 0 skipped. |
| `npm run test:e2e` in `frontend` | 11 passed, 0 failed, 0 skipped. |
| `npm run qa:agent:test` | 30 passed, 0 failed, 0 skipped. Claude and Gemini transport tests use stubbed network responses. |
| `npm run qa:agent:demo -- --scenario login --no-screenshots` | Exit 0. Run `mock-20261209T155413-43874155` completed offline and kept the simulated defect failing. |
| `npm run qa:agent:report -- mock-20261209T155413-43874155` | Exit 0. The regenerated HTML matched byte for byte. |
| `npm run qa:agent:approve -- mock-20261209T155413-43874155 --approve-reviewed` | Exit 0. Saved a verified copy inside the ignored run directory. |
| `actionlint .github/workflows/qa.yml` | Previously verified. Hosted CI for the Claude change remains unverified. |

The baseline already passed the 122 original cases before the agent changes. The experiment covers two controlled login scenarios and a clean control in local Chromium. General test discovery, arbitrary selector repair, and production defect detection remain outside the verified scope. [Existing QA matrix](../../TESTING.md)
