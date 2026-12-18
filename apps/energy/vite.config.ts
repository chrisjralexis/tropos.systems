import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { apiProxyPlugin } from '../../tools/vite-api-proxy.mjs';

// /api is proxied to the Core API so the app works unchanged locally and on Replit.
const target = process.env.TROPOS_API_PROXY ?? 'http://localhost:4000';

export default defineConfig({
  plugins: [react(), apiProxyPlugin(target)],
  server: { port: 5174, host: '0.0.0.0', allowedHosts: true },
  preview: { port: 5174, host: '0.0.0.0', allowedHosts: true },
});
