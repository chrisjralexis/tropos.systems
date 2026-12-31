import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { apiProxyPlugin } from '../../tools/vite-api-proxy.mjs';

// Dev: /api is proxied to the Core API. Production: server.mjs serves dist/ and proxies /api.
// This computer only, unless HOST says otherwise (a phone in a trusted network: HOST=0.0.0.0). A taken port is an error: the next one belongs to another application.
const host = process.env.HOST?.match(/^[\d.:a-f]+$/)?.[0] ?? (process.env.REPL_ID ? '0.0.0.0' : '127.0.0.1');
const target = process.env.TROPOS_API_PROXY ?? 'http://localhost:4000';
// The Experience Centre (public/start.html) is a static page outside the bundle. It gets the same licensed fonts as the
// applications under fixed names; without them it was drawn in whatever font the visitor's computer had.
const require = createRequire(import.meta.url);
const startPageFonts = (): Plugin => ({
  name: 'start-page-fonts', apply: 'build',
  generateBundle() {
    const add = (fileName: string, from: string) => this.emitFile({ type: 'asset', fileName: `fonts/${fileName}`, source: readFileSync(require.resolve(from)) });
    for (const [family, weights] of [['archivo', [400, 500, 600]], ['jetbrains-mono', [500, 600]]] as const) {
      for (const w of weights) add(`${family}-latin-${w}-normal.woff2`, `@fontsource/${family}/files/${family}-latin-${w}-normal.woff2`);
      add(`${family}-LICENSE.txt`, `@fontsource/${family}/LICENSE`);
    }
  },
});
export default defineConfig({
  plugins: [react(), apiProxyPlugin(target), startPageFonts()],
  server: { port: 5175, strictPort: true, host, allowedHosts: true },
  build: { outDir: 'dist', sourcemap: true, rollupOptions: { input: { main: 'index.html', designSystem: 'design-system.html' } } },
});
