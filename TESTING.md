# Testing

Run tests from the repository root after [installing the development dependencies](README.md#local-development).

## Unit and integration tests

Run the unit tests with:

```sh
npm run test:unit
```

Use `npm run test:integration` to run integration tests, or `npm run test:node` to run both suites. Tests that need local AT services start and stop their own copies.

## Browser tests

Install Chromium, then run the application and AT authentication browser tests:

```sh
npx playwright install chromium
npm run test:e2e
npm run test:at:browser
```

For Firefox and WebKit coverage as well, install all three engines and run both browser suites:

```sh
npx playwright install chromium firefox webkit
npm run test:e2e:desktop
npm run test:at:desktop
```

Once Chromium is installed, `npm test` runs the unit and integration tests followed by both browser suites in Chromium.

## Backend coverage

Run `npm run test:coverage` to execute the unit and integration tests with coverage
collection. Open `coverage/index.html` for the annotated source report. The same
run writes `coverage/lcov.info` for Codecov and `coverage/coverage-summary.json`
for a machine-readable summary.

Backend modules with runtime code count even when the tests never load them.
Declaration files and modules containing only TypeScript types are excluded.
For an early feature review, run the same command locally. Automatic coverage
starts on pull requests targeting `develop` and continues on `main`.

Coverage is informational while the team establishes a baseline. Passing tests
and high coverage still require comparison against the issue's acceptance
criteria. See [QA tooling](docs/development/qa-tooling.md) for CI and service setup.

## Adding tests

Work with QA on the tests for your feature. QA owns test implementation and accessibility checks, collaborating with frontend and backend implementers.

Place unit tests in `tests/unit/` and integration tests in `tests/integration/`, using the filename suffix `.test.ts`.

Use Playwright for browser tests. Put application tests in `tests/browser/` and local AT authentication tests in `tests/at-browser/`.

The AT browser suite starts its own local accounts and sign-in page. It verifies that the browser can sign in, obtain a service token, and restore the same session after a reload. The backend integration suite exercises player registration and authenticated score submission through the ranking API.

### Tests that use a player account

Run `npm run dev:services` to start the local account services. The terminal prints the test handles and their password. The services write their directory URL and account details to `.local/at.json`. Leave them running while you work so the accounts keep their identities.

For a browser test, use the app's sign-in screen. Configure its OAuth client for loopback HTTP and the `plc` directory from `.local/at.json`. The file lists each test handle with its DID and provider URL. Use those entries to resolve the local handles.

On the API side, pass the same directory to the authenticator when starting the test server:

```ts
const config = JSON.parse(await readFile('.local/at.json', 'utf8'));
const registration = rankingRegistration('http://127.0.0.1:5173');
const authenticate = createTestAuthenticator(config, registration.service);
const handler = createApiHandler(storage, registration, authenticate);
```

`createTestAuthenticator` is in `scripts/dev/check-server.ts`. Use the frontend's origin for `rankingRegistration` so the API accepts service tokens issued for that app.

Open the app in Playwright and sign in with one of the printed handles. Enter the password at the provider and approve access. On returning to the app, register a player profile for that account. Open the screen you want to test in the same browser context to keep using that player.

For a backend route test, you can supply the caller directly. Create a player in the test database with `storage.findOrCreateUserByDid(did, profile)` and use the returned `id` to set up their data. Start the test server with `createApiHandler(storage, registration, async () => did)`. Requests to that handler now run as the registered player. For example, a score submitted without a `userId` should be stored under the ID returned at registration.

## Failed CI checks

The [branch gates](CONTRIBUTING.md#ci-checks) determine which suites run for a PR. Open a failed check's log to find the test and its error. For browser failures, download the `playwright-results` artifact from the workflow run to inspect the report and retained traces.
