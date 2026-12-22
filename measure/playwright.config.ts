import base from '../playwright.config';
import { devices } from '@playwright/test';
const root = require('node:path').resolve(__dirname, '..') + '/';
export default { ...base, testDir: '.', timeout: 120_000, retries: 0, failOnFlakyTests: false, reporter: [['dot']],
  webServer: (base.webServer as any[]).map((s) => ({ ...s, cwd: s.cwd ? root + s.cwd : root })),
  projects: [{ name: 'firefox', use: { ...devices['Desktop Firefox'] }, testMatch: /first-load\.spec\.ts/ }] };
