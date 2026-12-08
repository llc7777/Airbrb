# QA agent test design

The live experiment uses the existing login contract from `AUTH-01`. A registered synthetic user with correct credentials must receive HTTP 200 from `POST /user/auth/login`, navigate to `/`, and see the authenticated My Hosting control. The reviewed browser suite supplies the reference contract for those assertions. [Auth regression tests](../../frontend/e2e/auth.spec.js) · [Executable agent policy](../../frontend/qa-agent/policy.js)

| Risk | Existing verification | Agent demo scope |
| --- | --- | --- |
| Valid credentials no longer grant access | `AUTH-01` registration, logout, login, and host navigation | Two generated login cases, with a clean control. |
| Incorrect credentials or duplicate registration grant access | `AUTH-02` and `AUTH-03` | Reruns `AUTH-02` unchanged after agent checks. |
| Signed-out access reaches host-only features | `AUTH-04` covers UI redirects and API rejection | Covered by full regression. |
| Listing changes are lost or booking outcomes disagree | `LIST-01` and `BOOK-02` | Covered by full regression. |
| Date or rating boundaries allow invalid input | `BOOK-01` and `ReviewDialog` | Reruns the 13 review component cases. |
| A server error leaves the user unable to recover | `ERR-01` simulates a 503 on listing creation and verifies a real retry | Reruns `ERR-01` unchanged. The agent independently simulates a 503 on valid login. |

## Generated cases

The provider returns JSON containing two case IDs, requirement, risk, precondition, fixture, ordered actions, assertion IDs, and evidence requirements. A local validator requires the intact `AUTH-01` oracle and the four permitted actions. The runner generates an inspectable JSON plan for each phase and executes the approved login scenario in Playwright. Login credentials, destinations, and expected values come from the local harness. [Schema and validation](../../frontend/qa-agent/policy.js) · [Playwright harness](../../frontend/qa-agent/browser/login.pw.js)

| Case | Fixture | First-run expectation | Revalidation expectation |
| --- | --- | --- | --- |
| `QA-LOGIN-01` | Change the rendered text of the original submit button from Login to Sign in. Keep the same form and submit element. | The exact Login locator finds zero matches and sends zero requests. | The unique Sign in locator triggers real HTTP 200 and both signed-in UI assertions pass. |
| `QA-LOGIN-02` | Keep Login in the DOM. Intercept a valid login POST with a test-only 503 response. | The button is located and submits. HTTP 200 and signed-in state expectations fail. | Same approved plan, same injected response, and the original business assertions still fail. |
| `QA-LOGIN-CONTROL` | Use the normal login form and real Express API with a new synthetic account. | All three business assertions pass. | All three business assertions pass again. |

An exploratory review of search, availability rules, notification delivery, cross-browser behavior, and accessibility would require separate test design. Any changed product requirement needs a reviewed contract before automated assertions can change. [Full regression matrix](../../TESTING.md)
