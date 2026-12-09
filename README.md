# Airbrb

Airbrb is a React accommodation-booking app built for UNSW COMP6080 Assessment 4.

## AI-Powered QA Agent

The agent uses **Claude Opus 5.5** and **Playwright** to turn a reviewed login contract into executable scenarios, classify failures against browser evidence, and repair a confirmed locator change in a disposable test plan. A live run completed all six stages and verified the repair with the original assertions. The simulated login regression was flagged for human review and still failed on rerun. [Run results](docs/qa-agent/RESULTS.md)

```mermaid
flowchart LR
  A[Test Design] --> B[Automated Execution] --> C[Failure Analysis]
  C --> D[Auto-healing] --> E[Revalidation] --> F[Reporting]
  C --> H[Block defect for human review] --> E
```

![Live Claude Opus 5.5 QA report showing one verified locator repair, one retained simulated regression, and 16 passing checks](docs/images/qa-agent/claude-opus/06-final-report.png)

*Claude Opus 5.5 with Chromium and the local Airbrb backend. Run `live-20261209T155954-2e6688ca`.*

| Measured in the live login demo | Result |
| --- | --- |
| Demo case passes | 0/2 initially, 1/2 after revalidation |
| Locator changes repaired | 1/1, with an identical protected plan hash |
| Simulated defects still failing | 1/1 |
| Related regression tests | 16/16 passed |
| Runtime before screenshot export | 34.900 seconds |
| Claude API calls | 4/4 successful, with no retries |

With Node.js `24.20.0`, install both packages and run the agent from `frontend`.

```bash
npm --prefix backend ci
npm --prefix frontend ci
cd frontend
npx playwright install chromium
npm run qa:agent:demo -- --scenario login
```

`npm run qa:agent:live -- --scenario login` uses `CLAUDE_API_KEY` from the environment or the ignored root `.env`. The agent starts both local servers and prints the report path under `frontend/.qa-agent/runs/`. Regenerate a saved report offline with `npm run qa:agent:report -- RUN_ID`.

[Six-stage walkthrough and gallery](docs/qa-agent/README.md) · [Test design](docs/qa-agent/TEST_DESIGN.md) · [Healing policy](docs/qa-agent/HEALING_POLICY.md) · [Reproduction](docs/qa-agent/REPRODUCTION.md) · [Sanitized live run JSON](docs/qa-agent/evidence/claude-opus-run.json)

## Airbrb application

Guests browse published listings, request stays, and review a listing after the host accepts a booking. Hosts create listings, publish availability, and approve or decline requests. The app uses the course-provided Express backend. [Original coursework requirements](https://github.com/llc7777/Airbrb/blob/ca4811db60e26f9fade400c8be34240ef9d6a2bc/README.md)

**Local verification on 8 Dec 2026** · 11 Playwright, 32 Vitest, and 79 Jest tests passed on Windows 11. Both lint commands and the production build passed. The GitHub Actions workflow is configured. A hosted run remains unverified. [Detailed verification](docs/qa-results.md)

## QA coverage

| Layer | What runs |
| --- | --- |
| Playwright and Chromium | The real Vite app and Express API. Covers registration and login, rejected credentials, duplicate email, signed-out access, listing edits and publication, and same-day and reversed booking dates. |
| Host and guest browser sessions | Separate sessions create a request, check the three-night price, and verify acceptance or decline on both sides. An accepted guest submits a review and sees it after reload. |
| Controlled network failure | A single listing creation request returns a simulated HTTP 503. The test checks visible feedback, preserves the draft, and verifies one real save after retry. |
| Vitest, React Testing Library, and Jest | Component behavior, review rating boundaries, the original jsdom happy path against Express, and API regressions with Supertest. |
| GitHub Actions | Two jobs cover lint, build, Vitest and Jest, and Chromium. The browser job uploads its HTML report and available diagnostics. |

[Scenario matrix and debugging](TESTING.md) · [Codex-assisted test design and review](docs/qa-ai-review.md) · [Workflow](.github/workflows/qa.yml)

## Run locally

Use Node.js `24.20.0`, as pinned in both `.nvmrc` files, and npm. Install dependencies from the repository root.

```bash
npm --prefix backend ci
npm --prefix frontend ci
```

Start the API and frontend in separate terminals from the repository root.

```bash
npm --prefix backend start
```

```bash
npm --prefix frontend run dev
```

The default setup uses ports 3000 and 5005 without any environment variables. The development API persists to `backend/database.json`. For a different API port, set `AIRBRB_PORT` for the backend and the matching `VITE_API_URL`, such as `http://localhost:5100`, for Vite. [Open the app](http://localhost:3000) · [Open Swagger UI](http://localhost:5005/docs/) · [Default API port](frontend/backend.config.json)

## Run the tests

Run the application checks from the repository root.

```bash
npm --prefix backend run lint
npm --prefix frontend run lint
npm --prefix frontend run build
npm --prefix frontend test -- --run
npm --prefix backend test -- --runInBand
```

Run the browser commands from `frontend`. Playwright starts the app and API on dedicated ports with a fresh in-memory store.

```bash
npx playwright install chromium
npm run test:e2e
npm run test:e2e:report
```

Use `npm run test:e2e:ui` for interactive debugging or `npm run test:e2e:headed` to watch the browser. To regenerate the screenshots, run `npm run test:e2e:demo`. The command reruns the full browser suite and writes the captures to `frontend/test-results/demo/`. [All six screenshots and reproduction steps](docs/qa-results.md#browser-evidence)

## Browser evidence

**BOOK-02** · The guest sees the host's acceptance and the saved $555 total.

![Guest listing view with an accepted three-night booking and a $555 total](docs/images/qa/04-booking-workflow.png)

**ERR-01** · A simulated HTTP 503 appears in the real listing form. The draft stays available for a retry.

![Listing draft and alert after the simulated HTTP 503](docs/images/qa/05-error-handling.png)

**Playwright HTML report** · The actual local Chromium run recorded 11 passes.

![Playwright HTML report showing 11 passed Chromium cases](docs/images/qa/06-playwright-report.png)

## Scope and attribution

The browser evidence is desktop Chromium. Availability enforcement outside the published date window and server-side rating range enforcement are outside the verified scope. The portfolio runs entirely on loopback with synthetic data. [Scope details](TESTING.md#scope-and-limits)

Airbrb originated as UNSW COMP6080 coursework in this repository. The course supplied the backend and the assignment handout. The backend package declares the ISC license. Codex assisted with the test design, implementation, and review. Human sign-off is pending. [Historical setup and assignment](https://github.com/llc7777/Airbrb/blob/ca4811db60e26f9fade400c8be34240ef9d6a2bc/README.md) · [Backend package](backend/package.json) · [UI notes](UIUX.md) · [Accessibility notes](A11Y.md)
