// Phase 6.7.3: branding is configured in one place and the apps' page metadata agrees with it.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { appTitle, BRAND, ecosystemUrl, PRODUCTS, PROPOSED_DOMAINS } from '@tropos/shared';

const read = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8');

describe('Tropos Systems branding (Phase 6.7.3)', () => {
  it('ecosystem, tagline and products come from one configuration', () => {
    expect(BRAND).toMatchObject({ ecosystem: 'Tropos Systems', tagline: 'Intelligence. Integration. Transformation.' });
    expect(Object.values(PRODUCTS).map((p) => p.name)).toEqual(['Tropos Operations', 'Tropos Energy', 'Tropos Driver', 'Tropos Transition', 'Tropos Core']);
    expect(appTitle('energy', 'Solar resource')).toBe('Solar resource · Tropos Energy');
  });
  it('each web app title and description match the configuration', () => {
    for (const id of ['operations', 'energy', 'transition'] as const) {
      const html = read(`apps/${id}/index.html`);
      expect(html).toContain(`<title>${PRODUCTS[id].title}</title>`);
      expect(html).toContain(`content="${PRODUCTS[id].name}, part of Tropos Systems: ${PRODUCTS[id].description}"`);
    }
    expect(read('apps/operations/public/start.html')).toContain(BRAND.tagline);
  });
  it('proposed domains are documented but used nowhere as a default, link or callback', () => {
    expect(PROPOSED_DOMAINS.state).toMatch(/ownership not verified, nothing configured/);
    for (const app of ['operations', 'energy', 'driver', 'transition'] as const) {
      expect(ecosystemUrl(app, { protocol: 'http:', hostname: 'localhost' })).not.toMatch(/tropos\.systems|tropos.systems/);
    }
    expect(ecosystemUrl('energy', { protocol: 'https:', hostname: 'x.replit.dev' })).toBe('https://x.replit.dev:3001/');
    expect(ecosystemUrl('operations', { protocol: 'https:', hostname: 'x.replit.dev' })).toBe('https://x.replit.dev/');
    expect(ecosystemUrl('energy', { protocol: 'http:', hostname: 'localhost' }, { energy: 'https://energy.example.invalid' })).toBe('https://energy.example.invalid');
    expect(ecosystemUrl('energy', { protocol: 'http:', hostname: 'localhost' }, { energy: 'javascript:alert(1)' })).toBe('http://localhost:5174/'); // only https URLs are accepted
  });
});
