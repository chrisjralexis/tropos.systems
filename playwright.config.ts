import { defineConfig, devices } from '@playwright/test';

// End-to-end suite: starts a fresh Core API (embedded PGlite, synthetic seed),
// the Energy app, the Operations server, and static Driver web builds.
// Driver builds must exist first:  npm run e2e:prepare
const DRIVER_DEMO = process.env.DRIVER_DEMO_DIR ?? 'apps/driver/dist-demo';
const DRIVER_LIVE = process.env.DRIVER_LIVE_DIR ?? 'apps/driver/dist-live';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  // One retry in CI to DETECT flakiness; failOnFlakyTests then fails the run, so a flaky test is never silently
  // accepted (Phase 6.4). Investigate the cause; do not raise the retry count to hide it.
  retries: process.env.CI ? 1 : 0,
  failOnFlakyTests: !!process.env.CI,
  // Visual baselines are written only on an explicit --update-snapshots; a missing baseline fails (Phase 6.6).
  updateSnapshots: 'none',
  workers: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  // C.10.6: screens and dialogs come in with a short movement. A picture or a contrast check in the middle of it says nothing, so the
  // suite asks for no movement, as a person can. c106-navigation.spec.ts runs with movement, and tests that it can be switched off.
  use: { trace: 'off', screenshot: 'only-on-failure', contextOptions: { reducedMotion: 'reduce' } },
  projects: [
    // PLAYWRIGHT_EXECUTABLE_PATH: a browser that is there already (docs/handbook/10-troubleshooting.md). CI uses the one that belongs to this Playwright.
    { name: 'chromium', use: { ...devices['Desktop Chrome'], ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } } : {}) } },
    // Phase 6.6 cross-browser smoke (CI job "cross-browser", PW_CROSS_BROWSER=1): the every-screen sweep on the other
    // engines and with mobile emulation. Emulation is not a real iPhone, Safari or Android device. C.10.6: also moving between
    // screens (Back, focus, scrolling), where the engines differ most.
    ...(process.env.PW_CROSS_BROWSER ? [
      { name: 'firefox', use: { ...devices['Desktop Firefox'] }, testMatch: /(qa-sweep|c106-navigation|c11f-website-interaction)\.spec\.ts/ },
      { name: 'webkit', use: { ...devices['Desktop Safari'] }, testMatch: /(qa-sweep|c106-navigation|c11f-website-interaction)\.spec\.ts/ },
      { name: 'mobile-webkit', use: { ...devices['iPhone 13'] }, testMatch: /qa-sweep\.spec\.ts/ },
      { name: 'mobile-chromium', use: { ...devices['Pixel 7'] }, testMatch: /qa-sweep\.spec\.ts/ },
    ] : []),
  ],
  webServer: [
    { command: 'npm run start -w @tropos/core-api', url: 'http://127.0.0.1:4000/readyz', env: { PORT: '4000', TROPOS_ENV: 'test', CROSS_PRODUCT_REPORTING: 'on', ORGANISATION_EXPORT: 'synthetic', RATE_LIMIT_PER_MIN: '5000', AUTH_RATE_LIMIT_PER_MIN: '1000', RATE_LIMIT_PER_USER_PER_MIN: '100000', CSMS_INGEST_TOKEN_CITRINEOS: 'e2e-csms-token-0123456789abcdefghijklmn' }, reuseExistingServer: false, timeout: 120_000 },
    { command: 'npx vite --port 5174 --strictPort', cwd: 'apps/energy', url: 'http://127.0.0.1:5174', reuseExistingServer: false, timeout: 60_000 },
    // Production-style Energy server (built app + same-origin /api proxy), as deployed: report sign-off is tested through it.
    { command: 'node server.mjs', cwd: 'apps/energy', url: 'http://127.0.0.1:5175/', env: { PORT: '5175', TROPOS_ENV: 'test' }, reuseExistingServer: false },
    { command: 'node server.mjs', cwd: 'apps/transition', url: 'http://127.0.0.1:5176/healthz', env: { PORT: '5176', TROPOS_ENV: 'test' }, reuseExistingServer: false },
    // Tropos Field Mobile (C.9F.1): production-style server (built PWA + same-origin /api proxy).
    { command: 'node server.mjs', cwd: 'apps/field', url: 'http://127.0.0.1:5177/healthz', env: { PORT: '5177', TROPOS_ENV: 'test' }, reuseExistingServer: false },
    { command: 'node server.mjs', cwd: 'apps/operations', url: 'http://127.0.0.1:3000/healthz', env: { PORT: '3000' }, reuseExistingServer: false },
    { command: `node tests/e2e/static-server.mjs ${DRIVER_DEMO} 19006`, url: 'http://127.0.0.1:19006', reuseExistingServer: false },
    { command: `node tests/e2e/static-server.mjs ${DRIVER_LIVE} 8081`, url: 'http://127.0.0.1:8081', reuseExistingServer: false },
  ],
});
