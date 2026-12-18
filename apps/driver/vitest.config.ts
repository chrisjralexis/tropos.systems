import { defineConfig } from 'vitest/config';
// Pure-logic tests only (no React Native renderer). UI flows are covered by tests/e2e.
export default defineConfig({ test: { include: ['test/**/*.test.ts'], environment: 'node' } });
