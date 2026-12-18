import { defineConfig } from '@playwright/test';
import base from './playwright.config';

// Reuse the existing Energy journeys and their fresh synthetic Core fixture.
// Do not start Driver/Transition or require unrelated native/web exports.
const servers = !base.webServer ? [] : Array.isArray(base.webServer) ? base.webServer : [base.webServer];

export default defineConfig({
  ...base,
  testMatch: ['energy.spec.ts', 'energy-phase-c1.spec.ts'],
  retries: 0,
  outputDir: 'generated-artifacts/phase-c1-browser',
  reporter: [
    ['list'],
    ['json', { outputFile: 'generated-artifacts/phase-c1-browser.json' }],
  ],
  use: {
    ...base.use,
    screenshot: { mode: 'on', fullPage: true },
  },
  projects: [{
    name: 'chromium',
    use: {
      browserName: 'chromium',
      viewport: { width: 1280, height: 900 },
      launchOptions: { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined },
    },
  }],
  webServer: servers.filter((server) =>
    /:(4000|5174|5175|3000)(\/|$)/.test(String(server.url)),
  ),
});
