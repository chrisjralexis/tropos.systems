import { defineConfig, devices } from '@playwright/test';

// C.7.2: the institutional invitation journey with a managed identity provider, end to end in a browser: mock OIDC
// provider (authorization code + PKCE), Tropos Core in OIDC mode, and the production-style Tropos Transition server
// whose BFF completes the sign-in, plus the Operations server (organisation invitations, C.7.5). Needs the Transition
// and Operations builds (npm run e2e:prepare, or build both workspaces).
// Run: npx playwright test -c playwright.oidc.config.ts --trace off
export default defineConfig({
  testDir: 'tests/e2e-oidc',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  failOnFlakyTests: !!process.env.CI,
  workers: 1,
  reporter: [['list']],
  use: { trace: 'off', screenshot: 'only-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'node scripts/mock-idp.mjs', url: 'http://127.0.0.1:4310/healthz', reuseExistingServer: false,
      env: { PORT: '4310', ISSUER: 'http://127.0.0.1:4310', AUDIENCE: 'tropos-oidc-e2e', CLIENT_ID: 'tropos-web', REDIRECT_URIS: 'http://127.0.0.1:5276/,http://127.0.0.1:3300/auth/callback' } },
    { command: 'npx tsx tests/e2e-oidc/stack.mts', url: 'http://127.0.0.1:5276/healthz', reuseExistingServer: false, timeout: 120_000 },
  ],
});
