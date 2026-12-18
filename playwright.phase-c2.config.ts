import { defineConfig } from '@playwright/test';
import base from './playwright.config';

export default defineConfig({
  ...base,
  testMatch: ['operations.spec.ts', 'operations-phase-c2.spec.ts', 'energy-phase-c1.spec.ts'],
  retries: 0,
  outputDir: 'generated-artifacts/phase-c2-browser',
  reporter: [
    ['list'],
    ['json', { outputFile: 'generated-artifacts/phase-c2-browser.json' }],
  ],
  projects: [{
    name: 'chromium',
    use: {
      browserName: 'chromium', viewport: { width: 1280, height: 900 },
      launchOptions: { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined },
    },
  }],
  use: { ...base.use, screenshot: { mode: 'on', fullPage: true } },
  webServer: (Array.isArray(base.webServer) ? base.webServer : base.webServer ? [base.webServer] : [])
    .map(server => /:4000\//.test(String(server.url))
      ? { ...server, env: { ...server.env, ENTITLEMENT_MODE: 'enforce' } }
      : server),
});
