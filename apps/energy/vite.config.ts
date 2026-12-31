import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { apiProxyPlugin } from '../../tools/vite-api-proxy.mjs';

// /api is proxied to the Core API so the app works unchanged locally and on Replit.
// This computer only, unless HOST says otherwise (a phone in a trusted network: HOST=0.0.0.0). A taken port is an error: the next one belongs to another application.
const host = process.env.HOST?.match(/^[\d.:a-f]+$/)?.[0] ?? (process.env.REPL_ID ? '0.0.0.0' : '127.0.0.1');
const target = process.env.TROPOS_API_PROXY ?? 'http://localhost:4000';

export default defineConfig({
  plugins: [react(), apiProxyPlugin(target)],
  server: { port: 5174, strictPort: true, host, allowedHosts: true },
  preview: { port: 5174, strictPort: true, host, allowedHosts: true },
});
