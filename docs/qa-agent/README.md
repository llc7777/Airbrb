# Airbrb AI-powered QA Agent

Claude Opus 5.5 and Playwright completed the six-stage login workflow on 10 December 2026 (KST). Run `live-20261209T155954-2e6688ca` designed two scenarios, verified one locator repair, retained one simulated product failure, and passed all 16 related checks. The captures below come from that run. [Verified results](RESULTS.md) · [Live run data](evidence/claude-opus-run.json)

```mermaid
flowchart LR
  A[Test Design] --> B[Automated Execution]
  B --> C[Failure Analysis]
  C --> D[Auto-healing]
  C --> H[Block defect for human review]
  H --> E[Revalidation]
  D --> E
  E --> F[Reporting]
```

The CLI validates the plan and classifications from Claude's Messages API against the local policy. Playwright runs the approved actions, and the reporter writes JSON, Markdown, and escaped HTML. The offline mode uses deterministic mock responses with the same browser and policy code. Codex assisted implementation and review. [Agent source](../../frontend/qa-agent) · [Reproduction](REPRODUCTION.md) · [Healing policy](HEALING_POLICY.md)

## 1. Test design

Opus receives the reviewed `AUTH-01` contract and returns two structured scenarios. The validated plan retains HTTP 200, navigation to `/`, and the visible My Hosting control. [Design and risk coverage](TEST_DESIGN.md) · [Live run data](evidence/claude-opus-run.json)

![Opus test plan showing case IDs, ordered actions, and three assertions](../images/qa-agent/claude-opus/01-test-design.png)

## 2. Automated execution

Chromium runs both plans and the clean control in fresh contexts. The first fault changes the existing submit label. The second turns a valid login request into a simulated 503. Both initial cases fail while the control passes. The run JSON records case timing, matched controls, login request count, response status, and the observed signed-in state. [Live run data](evidence/claude-opus-run.json)

![Initial Playwright execution with two failing demo cases and a passing login control](../images/qa-agent/claude-opus/02-initial-execution.png)

## 3. Failure analysis

The first case found zero Login controls, one Sign in control on the same submit element, and zero requests. The second found the original submit button, received a 503, and stayed signed out. Opus classified the cases as locator drift and a product defect. The local evidence checks agreed with both classifications. [Evidence rules](HEALING_POLICY.md) · [Live run data](evidence/claude-opus-run.json)

![Opus and local classifications showing locator drift and a simulated product failure](../images/qa-agent/claude-opus/03-failure-analysis.png)

## 4. Auto-healing

The agent applied one diff to the generated copy, changing the exact visible name from `Login` to `Sign in` within the original form. The policy preserved the role, exact matching, test actions, and required assertions. It blocked repair for the simulated product failure. [Applied locator diff](evidence/claude-opus-locator.diff)

![Applied locator diff and the blocked simulated product regression](../images/qa-agent/claude-opus/04-auto-healing.png)

## 5. Revalidation

The repaired case signs in through the local Express backend. The original assertions still fail for the simulated 503 case. The protected plan hash is identical before and after repair. The clean login control and all 16 related checks pass. [Live run data](evidence/claude-opus-run.json)

![Revalidation showing the repaired login passing, the simulated regression failing, and the protected plan hash](../images/qa-agent/claude-opus/05-revalidation.png)

| Before repair | After repair |
| --- | --- |
| ![Actual login form with the Sign in label that the original selector missed](../images/qa-agent/claude-opus/07-airbrb-before.png) | ![Actual Airbrb landing page showing authenticated host navigation after repair](../images/qa-agent/claude-opus/08-airbrb-after.png) |

## 6. Reporting

The orchestration completed in 34.900 seconds before screenshot export. All four Claude calls succeeded, and the final report records the simulated product failure as a failed case. The report can be regenerated from the saved run without any provider calls. [Regeneration command](REPRODUCTION.md#results-and-review) · [Measured results](RESULTS.md)

![Live QA report summarizing the repair, retained failure, regression totals, and model attempts](../images/qa-agent/claude-opus/06-final-report.png)

## Simulated defect report

| Field | Observation |
| --- | --- |
| Case | `QA-LOGIN-02`, valid login receives HTTP 503 |
| Impact and priority rationale | High impact within the scenario. A registered user cannot reach the authenticated experience. A matching issue in a live environment would warrant prompt investigation. |
| Steps | Register a synthetic account, open `/login`, fill its valid credentials, and submit while the test-only interceptor is active. |
| Expected | HTTP 200, navigation to `/`, and a visible My Hosting control. |
| Actual | HTTP 503, the signed-out login page, and visible service-failure feedback. |
| Disposition | Keep the failed assertion, reject healing, and route the observation for human review. |

![Login form with the simulated service-failure message after valid credentials are submitted](../images/qa-agent/claude-opus/09-protected-regression.png)
