#!/usr/bin/env node
// Shows the built demonstration on this computer with the headers it will have: npm run preview:public-demo, or serve.mjs [port].
import { createSiteServer } from '../../apps/website/scripts/serve.mjs';
import path from 'node:path';
import { demoSecurity } from './headers.mjs';

const server = createSiteServer(path.resolve(import.meta.dirname, '../../public-demo'), demoSecurity());
server.listen(Number(process.argv[2] ?? 4700), '127.0.0.1', () => console.log(`public demonstration: http://127.0.0.1:${server.address().port} (this computer only)`));
