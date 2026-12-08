# Airbrb AI-powered QA Agent

The agent turns a reviewed Airbrb login contract into two executable plans, runs Chromium, compares the failures with a healthy control, applies one policy-approved locator repair, and runs the unchanged assertions again. The report records the simulated product failure even when the orchestrator completes successfully. [Measured results and run IDs](RESULTS.md)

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

The CLI validates provider output, executes approved actions through the existing Playwright setup, compares model classifications with local evidence, and saves a disposable repair plan for the rerun. The reporter builds Markdown, JSON and escaped HTML from the actual results. The runtime can use the official Gemini SDK or the deterministic offline provider. Codex assisted implementation and review. Gemini is the runtime provider in explicit live mode. [Agent source](../../frontend/qa-agent) · [Reproduction](REPRODUCTION.md) · [Healing policy](HEALING_POLICY.md)

## 1. Test design

The provider receives the reviewed `AUTH-01` contract and returns two structured plans. The validated plan retains HTTP 200, navigation to `/`, and the visible My Hosting control. The screenshot shows the plan and the provider mode recorded for the curated run. [Design and risk coverage](TEST_DESIGN.md) · [Run data](evidence/run.json)

![Generated login test plan showing case IDs, ordered actions, and three assertions](../images/qa-agent/01-test-design.png)

## 2. Automated execution

Chromium runs both plans and the uninjected control in fresh contexts. The first fault changes the existing submit label. The second turns a valid login request into a simulated 503. Both initial cases fail while the control passes. The run JSON records case timing, matched controls, login request count, response status, and the observed signed-in state. [Run data](evidence/run.json)

![Initial Playwright execution with two failing demo cases and a passing login control](../images/qa-agent/02-initial-execution.png)

## 3. Failure analysis

The first case found zero Login controls, one Sign in control on the same submit element, and zero requests. The second located the original submit button and received a 503, with the signed-in state missing. The provider's findings reference the initial cases and the policy independently checks the strength of each classification. [Evidence rules](HEALING_POLICY.md) · [Run data](evidence/run.json)

![Failure classification showing locator drift and a protected product failure](../images/qa-agent/03-failure-analysis.png)

## 4. Auto-healing

The agent applied one diff to the generated copy. The exact visible name changes from `Login` to `Sign in` within the original form. Role, exact matching, test actions, and required assertions stay pinned. The product-failure case receives no patch. [Measured locator diff](evidence/locator.diff)

![Applied locator diff and the blocked simulated product regression](../images/qa-agent/04-auto-healing.png)

## 5. Revalidation

The repaired case signs in through the real Express backend. The same HTTP and UI oracle still fails for the simulated 503 case. The protected plan hash is identical before and after repair. The clean login control and 16 related regressions pass. [Run data](evidence/run.json)

![Revalidation showing the repaired login passing, the simulated regression failing, and the protected plan hash](../images/qa-agent/05-revalidation.png)

| Before repair | After repair |
| --- | --- |
| ![Actual login form with the Sign in label that the original selector missed](../images/qa-agent/07-airbrb-before.png) | ![Actual Airbrb landing page showing authenticated host navigation after repair](../images/qa-agent/08-airbrb-after.png) |

## 6. Reporting

The final report counts the run separately from individual Playwright outcomes. It records the approved repair, the protected failure, the related checks, and provider attempts. The report can be regenerated from the saved run without any provider calls. [Regeneration command](REPRODUCTION.md#results-and-review) · [Measured results](RESULTS.md)

![Generated final report summarizing the repair, retained failure, regression totals, and model attempts](../images/qa-agent/06-final-report.png)

## Simulated defect report

| Field | Observation |
| --- | --- |
| Case | `QA-LOGIN-02`, valid login receives HTTP 503 |
| Impact and priority rationale | High impact within the scenario. A registered user cannot reach the authenticated experience. A matching issue in a live environment would warrant prompt investigation. |
| Steps | Register a synthetic account, open `/login`, fill its valid credentials, and submit while the test-only interceptor is active. |
| Expected | HTTP 200, navigation to `/`, and a visible My Hosting control. |
| Actual | HTTP 503, the signed-out login page, and visible service-failure feedback. |
| Disposition | Keep the failed assertion, reject healing, and route the observation for human review. |

![Login form with the simulated service-failure message after valid credentials are submitted](../images/qa-agent/09-protected-regression.png)
