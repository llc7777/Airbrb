# Airbrb test plan

The regression suite covers the public landing page, account access, the listing lifecycle, and the booking handoff between two users. Component tests cover rating controls and other UI behavior. Scenario IDs appear in the Playwright test titles and in the local evidence.

The QA agent reuses this browser setup for a separate login-maintenance experiment. Run `npm --prefix frontend run qa:agent:test` for its offline unit checks or `npm --prefix frontend run qa:agent:demo` for the controlled Chromium workflow. [Agent test design](docs/qa-agent/TEST_DESIGN.md) · [Measured results](docs/qa-agent/RESULTS.md)

## Scenario matrix

| ID | Preconditions and test input | Expected outcome | Test file and title | Mode · local status |
| --- | --- | --- | --- | --- |
| SMOKE-01 | Signed-out browser opens `/`. | Local `GET /listings` succeeds and the landing page shows the browse and login controls. | [smoke.spec.js](frontend/e2e/smoke.spec.js) · `loads the public landing page and its local listings API` | Playwright, real backend · Passed |
| AUTH-01 | Register a fresh user, log out, reload, and use the same credentials to sign in. | Registration and logout succeed, signed-out navigation survives reload, and sign-in opens My Hosted Listings. | [auth.spec.js](frontend/e2e/auth.spec.js) · `registers, logs out, and signs back in` | Playwright, real backend · Passed |
| AUTH-02 | Seed a new account and enter its email with a wrong password. | HTTP 400 and `Invalid email or password`. Public navigation remains signed out after leaving the form. | [auth.spec.js](frontend/e2e/auth.spec.js) · `rejects an incorrect password without signing in` | Playwright, real backend · Passed |
| AUTH-03 | Register with an existing email and different credentials. | HTTP 400 and `Email address already registered`. The original credentials still work. | [auth.spec.js](frontend/e2e/auth.spec.js) · `rejects a duplicate email and preserves the original login` | Playwright, real backend · Passed |
| AUTH-04 | Open each of the four host URLs and call `GET /bookings` without credentials. | The UI redirects to `/login`. The Express endpoint independently returns HTTP 403 and `Invalid Token`. | [auth.spec.js](frontend/e2e/auth.spec.js) · `blocks signed-out access to hosting UI and API` | Playwright, real backend · Passed |
| LIST-01 | Create a draft with a synthetic host. Edit the title, thumbnail, and nightly rate. Reload, then publish June 2028 availability. | The new title, decoded image, and $210 rate survive reload. The host gets the Unpublish control and a separate signed-out visitor sees the published title. | [listings.spec.js](frontend/e2e/listings.spec.js) · `creates, edits, and publishes a listing that survives reload` | Playwright, real backend · Passed |
| BOOK-01 | Sign in as a guest on a published listing. Check in on June 12 and check out on June 12 or June 11. | The visible end-date error appears and the dialog remains open. No booking POST is sent and the account has no booking in the API. | [bookings.spec.js](frontend/e2e/bookings.spec.js) · `rejects a same-day date range before sending a booking` and `rejects a reversed date range before sending a booking` | Playwright, real backend, UI validation · Both passed |
| BOOK-02 | A guest requests June 12–15 at $185/night. The listing owner accepts or declines in a separate context. | The guest sees pending, the host sees the request and $555 total, and both see the specific decision. The guest's dates and total survive reload. | [bookings.spec.js](frontend/e2e/bookings.spec.js) · `shows the accepted request in separate host and guest sessions` and `shows the declined request in separate host and guest sessions` | Playwright, real backend · Both passed |
| ERR-01 | A signed-in host submits a listing. Intercept `POST /listings/new` with HTTP 503, remove the interception, then retry. | The form shows an error with the title and price intact. The first attempt creates zero records. The real retry creates exactly one. | [error-handling.spec.js](frontend/e2e/error-handling.spec.js) · `keeps the listing draft after a simulated 503 and saves it on retry` | Playwright, mocked first POST and real retry · Passed |
| REV-01 | Test no rating, clearing a rating, and submitting at 1 and 5 stars. Submit a 5-star review in the browser after host acceptance. | No rating blocks submit. Valid ratings reach the component callback. The browser shows a success message and retains the new comment after reload. Declined guests have no review action. | [ReviewDialog.test.jsx](frontend/src/__test__/ReviewDialog.test.jsx) · `does not call onSubmit when no rating is selected`, `disables submission again when the selected rating is cleared`, `submits the minimum one-star rating and closes the dialog`, `calls onSubmit with rating and comment when submit is clicked`. [bookings.spec.js](frontend/e2e/bookings.spec.js) · `REV-01 submits a review for the accepted booking` step | Vitest/RTL and Playwright with real backend · Passed |
| CI-01 | A PR targets `master`, a commit lands on `master`, or the workflow is invoked manually. | Separate application and Chromium jobs fail on regression. Browser results and diagnostics upload for seven days. | [qa.yml](.github/workflows/qa.yml) · `Lint, build, Vitest and Jest` and `Playwright Chromium` | GitHub Actions · Configured and checked locally. Hosted run unverified. |
| AI-01 | Codex derives scenarios from the app, inspects assertions, and runs regressions. | The record names corrections, verified results, and review limits. | [QA review record](docs/qa-ai-review.md) | Agent review · Complete. Human sign-off pending. |

## Existing coverage

- `NotificationSnackbar` checks message and severity rendering, manual close, and auto-dismiss. `NavigationBar` checks routing, sign-in state, and logout. [Existing frontend suites](frontend/src/__test__)
- `HappyPath` preserves the original jsdom flow through registration, listing creation, title update, publish and unpublish, guest booking, logout, and sign-in. The newer `LIST-01` browser case also checks a real thumbnail edit. [Original flow](frontend/src/__test__/HappyPath.test.jsx)
- Jest and Supertest run the original backend API suite against the Express app with an ephemeral port and an in-memory database. [API tests](backend/test/main.test.js)

## Running and debugging

After installing the packages and Chromium as described in the README, run these commands from `frontend`.

```bash
npm run test:e2e
npm run test:e2e -- --grep BOOK-02
npm run test:e2e:ui
npm run test:e2e:headed
npm run test:e2e:report
npm run test:e2e:demo
```

The HTML report links traces and screenshots for failures. Open a trace from the report or use `npx playwright show-trace path/to/trace.zip` with the path printed by the test runner. A normal run writes ignored output to `playwright-report/` and `test-results/` under `frontend`. The demo command adds six screenshots under `test-results/demo/`. [Install and run commands](README.md#run-the-tests) · [Evidence list](docs/qa-results.md#browser-evidence)

## Data isolation

Playwright starts the Vite app at `127.0.0.1:13000` and Express at `127.0.0.1:15005`. It fails if either port is already in use. Each test uses its own browser context and fixture data. Accounts use `example.test` with unique suffixes, listing titles have unique suffixes, and booking dates and prices are fixed. Two parallel workers share one disposable API process. Bookings use an additional browser context for the host, which the test closes. The Express store starts empty with each run and is discarded when that process exits. Vitest starts a separate loopback API on an OS-assigned port for the jsdom tests. [Playwright config](frontend/playwright.config.js) · [Vitest backend setup](frontend/scripts/vitest-backend.js)

## Scope and limits

- The tested browser target is desktop Chromium. Firefox, WebKit, mobile screens, and accessibility conformance were outside this run.
- Booking dates are validated in the browser for a positive night count. This suite leaves server-side date order and complete published-window enforcement unverified.
- Review ratings are tested at the component boundaries of no selection and 1–5 stars. API-level rating range enforcement is outside this suite.
- The auth checks cover login, logout, and signed-out access. Token invalidation, cross-account access, and security testing are outside this portfolio run.
- Listing persistence is verified across navigation and reload using the same isolated API process. The browser suite has no restart-persistence test for the development JSON store.
