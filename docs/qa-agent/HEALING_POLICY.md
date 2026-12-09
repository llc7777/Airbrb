# Locator healing policy

Model output is a constrained JSON proposal. Playwright checks the original contract and the local policy decides whether the proposed locator can run. The demo uses exact accessible names inside the login form, stable browser setup, one initial attempt, and one revalidation attempt. [Policy source](../../frontend/qa-agent/policy.js)

| Failure class | Evidence required | Action |
| --- | --- | --- |
| `locator_drift` | Original accessible name matches zero controls, candidate matches exactly one, the same form owns the single submit element, no login POST was sent, and the clean control passed. | Consider one exact-name proposal when the provider and local classification agree. |
| `product_defect` | The unique original control sends a request, the controlled response is HTTP 503, and the authenticated state fails against the passing clean control. | Keep the original plan and flag for human review. |
| `environment_failure` | The healthy control or browser execution fails before usable evidence. | Stop repair. Investigate the test environment. |
| `flaky_or_inconclusive` | A response times out without the expected contract evidence. | Retain the failure for investigation. |
| `unknown` | Evidence is missing, the control is ambiguous, or observations do not match a supported class. | Reject the repair. |

The allowed patch changes the `name` of the `clickFormSubmit` locator in one generated case. The role, form scope, exact-match flag, assertion IDs, inputs, step order, and case count are protected. The agent compares a SHA-256 digest of the plan with the name field excluded before it permits the rerun. The negative case and normal control run with their existing locators. Unit tests reject extra fields for shell commands, file writes, URLs, skipped tests, forced clicks and changed assertions. [Policy tests](../../frontend/qa-agent/tests/lifecycle.unit.js)

Automatic healing writes the run-local plan and diff only. A reviewer can explicitly retain a verified plan with `npm run qa:agent:approve -- RUN_ID --approve-reviewed`. This writes an approved copy to that run directory after validating the plan and digest again. A permanent change to a checked-in test requires a separate human-reviewed code change. [Reproduction commands](REPRODUCTION.md)
