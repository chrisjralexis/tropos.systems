// The build of the public demonstration of Tropos Energy: static files, relative addresses, no server (docs/115).
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const here = import.meta.dirname;
export default defineConfig({ root: here, base: './', publicDir: false, plugins: [react()], define: { 'import.meta.env.VITE_PUBLIC_DEMO': '"yes"' }, build: { outDir: path.join(here, '../../../public-demo/energy'), emptyOutDir: true, assetsInlineLimit: 0, sourcemap: false } });
