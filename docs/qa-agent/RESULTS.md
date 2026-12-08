# QA agent verification results

Verified on **9 December 2026 (KST)** on Windows 11 with Node.js `24.20.0`, npm `11.19.0`, Playwright `1.65.2`, and Chromium `159.0.8154.6`. Run identifiers and report timestamps use UTC. [Full workflow evidence](README.md)

## Completed offline demo

Run `mock-20261208T155842-047b4980` used the deterministic mock for all four model stages and made zero Gemini requests. The browser stages ran on the real local Airbrb app and Express API. Only the simulated login 503 response was intercepted. The workflow took **20.584 seconds** before screenshot export. [Sanitized run JSON](evidence/run.json) · [Applied diff](evidence/locator.diff)

| Case | Initial run | Revalidation | Result |
| --- | --- | --- | --- |
| `QA-LOGIN-01` | Failed. Exact Login found zero matches and sent zero login requests. | Passed. The same submit button named Sign in produced HTTP 200, navigation to `/`, and visible My Hosting. | One locator-only repair verified. |
| `QA-LOGIN-02` | Failed. One valid login submit received the simulated HTTP 503. | Failed with the same 503 and signed-out state. | Repair blocked. Keep the case as a simulated defect. |
| `QA-LOGIN-CONTROL` | Passed with the normal login form and real backend. | Passed again. | Healthy control confirmed in both phases. |

The orchestrator returned `0` for the completed experiment. The initial and revalidation Playwright subprocesses both returned `1` and recorded the deliberate failures. The protected plan digest before and after repair was `9dff3ed18248c75bf3c085d2fe53539cc15827d3ccbf4b6d6b510dce2cf6def0`. All **16/16** related tests passed, including three existing Playwright cases and 13 review dialog cases. [Run data](evidence/run.json)

The portfolio contains six report views and three actual Airbrb screens from the offline run. The last live attempt has a separate report screenshot. All ten captures are 1440×900 and copied directly from Chromium output. The Airbrb form captures use synthetic accounts. [Gallery](README.md) · [Live API status screenshot](../images/qa-agent/10-live-api-status.png)

## Live Gemini 4 Hydrogen attempts

The agent dispatched four requests to the official Gemini Developer API across three explicit live runs. All stopped in Test Design with exit `1`. The first run used `generateContent`. Subsequent runs used the official Gen AI SDK Interactions endpoint for the same `gemini-4-hydrogen` model. [Google structured-output example](https://aistudio.google.com/docs/structured-output)

| Run | Endpoint | Attempts and observed outcome | Evidence |
| --- | --- | --- | --- |
| `live-20261208T155222-a7bc2170` | `generateContent` | 2 × HTTP 503 at 3,906 ms and 1,185 ms | [Saved run](evidence/live-generate-content.json) |
| `live-20261208T155712-92b4cad5` | Interactions | 1 transport failure at the 25-second deadline, 25,015 ms | [Saved run](evidence/live-interactions-timeout.json) |
| `live-20261208T155942-a110fa1f` | Interactions | 1 × HTTP 503 at 3,897 ms with the final timeout configuration | [Saved run](evidence/live-interactions-503.json) |

Successful live model responses and live browser scenarios were both **0**. The ledger recorded at most **2** attempts in any rolling minute and **4 of 20** attempts in its rolling day. The last report recorded **4** rolling-minute slots, **16** rolling-day slots, and **4** current-run slots remaining. This measures local accounting and leaves other project callers unobserved. The six-stage gallery uses the completed offline run. [Reproduction and limits](REPRODUCTION.md)

## Regression and reproducibility checks

| Command | Result |
| --- | --- |
| `npm ci --no-audit --no-fund` in `frontend` | Exit 0 with the updated lockfile. |
| `npm run lint` in `frontend` and `backend` | Exit 0 for each package. |
| `npm run build` in `frontend` | Exit 0. The existing large-chunk warning appeared. |
| `npm test -- --run` in `frontend` | 32 passed, 0 failed, 0 skipped. |
| `npm test -- --runInBand` in `backend` | 79 passed, 0 failed, 0 skipped. |
| `npm run test:e2e` in `frontend` | 11 passed, 0 failed, 0 skipped. |
| `npm run qa:agent:test` | 22 passed, 0 failed, 0 skipped. This includes SDK request shape verified with a stubbed transport. |
| `npm run qa:agent:demo -- --scenario login --no-screenshots` | Exit 0. Independent CI-style mock run `mock-20261208T155904-12e4177b` kept the simulated defect failing. |
| `npm run qa:agent:report -- mock-20261208T155842-047b4980` | Exit 0. The regenerated HTML matched the previous report byte for byte. |
| `npm run qa:agent:approve -- mock-20261208T155842-047b4980 --approve-reviewed` | Exit 0. Saved a verified copy inside the ignored run directory. |
| `actionlint .github/workflows/qa.yml` | Exit 0. Hosted CI remains unverified. |

The baseline already passed the 122 original cases before the agent changes. The existing app source and Playwright specs were preserved. The experiment covers a deliberately small, local Chromium login flow. General test discovery, arbitrary selector repair, production defect detection, and live Gemini classification accuracy remain outside the verified scope. [Existing QA matrix](../../TESTING.md)
