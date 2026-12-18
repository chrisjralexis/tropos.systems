// Generates packages/design-tokens/tokens.css (CSS custom properties) from the authoritative token source
// packages/design-tokens/src/index.ts. Web apps import the CSS; services/core-api/test/design-tokens.test.ts
// fails when the file is out of date. Run: node_modules/.bin/tsx scripts/gen-design-tokens.ts [--check]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { toCssVariables } from '../packages/design-tokens/src/index';

const target = join(__dirname, '..', 'packages', 'design-tokens', 'tokens.css');
const css = toCssVariables();
if (process.argv.includes('--check')) {
  if (!existsSync(target) || readFileSync(target, 'utf8') !== css) {
    console.error('packages/design-tokens/tokens.css is out of date: run npx tsx scripts/gen-design-tokens.ts');
    process.exit(1);
  }
  console.log('design tokens CSS up to date');
} else {
  writeFileSync(target, css);
  console.log(`wrote ${target}`);
}
