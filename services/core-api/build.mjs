// Production build: bundle the API and the database CLI into plain JavaScript (dist/), inlining the
// workspace TypeScript packages (@tropos/*) and keeping npm dependencies external. Runs with `node`
// alone — no TypeScript runtime in production images.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const external = Object.keys(pkg.dependencies).filter((d) => !d.startsWith('@tropos/'));
await build({
  entryPoints: { server: 'src/server.ts', cli: 'src/db/cli.ts' },
  outdir: 'dist', outExtension: { '.js': '.mjs' },
  bundle: true, platform: 'node', format: 'esm', target: 'node22', sourcemap: true, external,
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  define: { 'process.env.TROPOS_BUILD': JSON.stringify('bundle') },
  logLevel: 'info',
});
