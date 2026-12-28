# Tests

Browser tests for the app, in Chromium and WebKit (the engine Safari uses). They run on every pull request. The app itself doesn't need any of this.

```
cd tests
npm ci
npx playwright install chromium webkit
npm test
```

All data is made up. Each test serves its own copy of the app on this computer, and backups go to a local copy of `server/worker.js`. Any request to another address is blocked and fails the test. To run the tests against another copy of the app, set `APP_DIR` to its folder.
