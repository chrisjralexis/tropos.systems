import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { apiProxyPlugin } from '../../tools/vite-api-proxy.mjs';

// Dev: /api is proxied to the Core API. Production: server.mjs serves dist/ and proxies /api.
const target = process.env.TROPOS_API_PROXY ?? 'http://localhost:4000';
export default defineConfig({
  plugins: [react(), apiProxyPlugin(target)],
  server: { port: 5175, host: '0.0.0.0', allowedHosts: true },
  build: { outDir: 'dist', sourcemap: true, rollupOptions: { input: { main: 'index.html', designSystem: 'design-system.html' } } },
});
