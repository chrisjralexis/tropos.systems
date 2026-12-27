// The build of the public demonstration of Tropos Energy: static files, relative addresses, no server (docs/115).
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { mailto } from '../../website/src/contact.mjs';

const here = import.meta.dirname;
export default defineConfig({ root: here, base: './', publicDir: false, plugins: [react()], define: { 'import.meta.env.VITE_PUBLIC_DEMO': '"yes"', 'import.meta.env.VITE_ENQUIRIES': JSON.stringify(JSON.stringify({ discuss: mailto('energy'), pilot: mailto('pilotSolar') })) }, build: { outDir: path.join(here, '../../../public-demo/energy'), emptyOutDir: true, assetsInlineLimit: 0, sourcemap: false } });
