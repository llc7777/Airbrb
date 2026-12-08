# QA verification results

Verified locally on **8 Dec 2026 (KST)** on 64-bit Windows 11 Pro with Node.js `24.20.0`, npm `11.19.0`, Playwright `1.65.2`, and headless Chromium `159.0.8154.6`. Counts record executed cases. `N/A` marks commands that produce a status instead of test counts. [Scenario matrix](../TESTING.md)

## Final local run

Commands in the table run from the repository root unless marked `frontend`.

| Command | Exit | Passed | Failed | Skipped | Observation |
| --- | --- | --- | --- | --- | --- |
| `npm --prefix backend ci` and `npm --prefix frontend ci` | 0 each | N/A | N/A | N/A | Clean npm lockfile installs for both packages. |
| `npm --prefix backend run lint` and `npm --prefix frontend run lint` | 0 each | N/A | N/A | N/A | ESLint passed for both packages. |
| `npm --prefix frontend run build` | 0 | N/A | N/A | N/A | Vite produced the production bundle and reported its existing large-chunk warning. |
| `npm --prefix frontend test -- --run` | 0 | 32 | 0 | 0 | Five Vitest files, including 13 review dialog cases and the original jsdom/Express happy path. |
| `npm --prefix backend test -- --runInBand` | 0 | 79 | 0 | 0 | One Jest/Supertest suite against the Express app and an in-memory store. |
| `npx playwright install chromium` (`frontend`) | 0 | N/A | N/A | N/A | Installed and verified the lockfile's Chromium target on Windows. |
| `npm run test:e2e` (`frontend`, `CI=true`) | 0 | 11 | 0 | 0 | Ten real-backend cases and one controlled 503 case with a real retry. The browser review is a step in the accepted booking test. |
| `npm run test:e2e -- --repeat-each=2` (`frontend`, `CI=true`) | 0 | 22 | 0 | 0 | Repeated the suite with two workers and fresh fixture identities. |
| `npm run test:e2e:demo` (`frontend`) | 0 | 11 | 0 | 0 | Reran Chromium and captured six screenshots, including the rendered report. |
| `actionlint .github/workflows/qa.yml` | 0 | N/A | N/A | N/A | Validated workflow syntax with actionlint `1.7.12`. |

The default `npm --prefix backend start` and `npm --prefix frontend run dev` commands also started successfully. Chromium loaded the app on port 3000 against the API on port 5005, and Swagger returned HTTP 200. The temporary empty development database from this smoke check was removed afterward.

**GitHub Actions** is configured. A hosted run remains unverified. The local run covered the application commands and browser tests. The Ubuntu system-dependency install and artifact upload are configured steps on the hosted runner. [Workflow](../.github/workflows/qa.yml) · [Playwright CI documentation](https://playwright.dev/docs/ci)

## Baseline and verified fixes

| Observation at baseline or during development | Result |
| --- | --- |
| Frontend lint and Vite build passed after `npm ci`. Vitest exited 1 with five environment errors and no tests because `jsdom` was missing. | Added the direct `jsdom` dependency. After enabling it, the old Vite counter/logo example still produced two failures and 28 cases passed. Replaced the starter assertions with three Airbrb route checks. |
| Existing Jest suite tried to bind port 5005 on import while the local dev API was running. That run returned 78 passes and one `EADDRINUSE` failure. Backend lint exited 1 due to a missing ESLint config. | Split Express app creation from the normal server entry point, enabled in-memory test storage, and restored backend lint configuration. The original 79 API cases pass. |
| A signed-out visit to `/listings/new` stayed on the host form although `GET /bookings` returned HTTP 403. | Reproduced in AUTH-04. The frontend now redirects from all four host routes to the login page. The backend check still verifies its 403 response. |
| Clearing a selected review star gave the dialog `null`, which allowed the submit callback to run with an empty rating. | Reproduced with Vitest using the rating widget's Empty control. The dialog treats `null` as no rating, keeps submit disabled, and still submits valid ratings at both endpoints. |

The final install also reported npm advisories in the existing dependency trees. There were 25 reported for the frontend and 118 for the backend at verification time, including development dependencies. A dependency upgrade and production security review were outside this QA scope. Existing MUI Grid warnings appeared during the jsdom happy path. [Coverage limits](../TESTING.md#scope-and-limits)

## Browser evidence

| Capture | Verified screen | Case |
| --- | --- | --- |
| [01-auth-success.png](images/qa/01-auth-success.png) | Signed-in host dashboard after registration, logout, and login. | [AUTH-01](../frontend/e2e/auth.spec.js) |
| [02-auth-negative.png](images/qa/02-auth-negative.png) | Visible `Invalid email or password` feedback with a synthetic login. | [AUTH-02](../frontend/e2e/auth.spec.js) |
| [03-listing-management.png](images/qa/03-listing-management.png) | Published host listing after a title, image, and nightly-rate edit. | [LIST-01](../frontend/e2e/listings.spec.js) |
| [04-booking-workflow.png](images/qa/04-booking-workflow.png) | Guest view of an accepted June 12–15 booking and its $555 total. | [BOOK-02](../frontend/e2e/bookings.spec.js) |
| [05-error-handling.png](images/qa/05-error-handling.png) | Real listing form displaying a **simulated HTTP 503** and retained draft. | [ERR-01](../frontend/e2e/error-handling.spec.js) |
| [06-playwright-report.png](images/qa/06-playwright-report.png) | Rendered report for the 11-case local Chromium run. | [Capture script](../frontend/scripts/capture-demo.js) |

After completing the README setup and installing Chromium, run these commands from `frontend`.

```bash
npm run test:e2e:demo
npm run test:e2e:report
```

The demo captures asserted screens at 1440×1000 and writes the PNGs under `frontend/test-results/demo/`. The report screenshot comes from a Chromium page loading the newly generated HTML report. The example accounts and listing details are synthetic. The cabin thumbnail is a local copy of a public-domain U.S. Fish and Wildlife Service photo. [Local setup](../README.md#run-locally) · [Photo source](https://commons.wikimedia.org/wiki/File:Log_cabin_house.jpg)
