import { afterEach, describe, expect, it } from 'vitest';
import { CHARGING_SITES } from '@tropos/shared/fixtures';
import { replaceSites } from '../src/data/sites';
import { buildHtml } from '../src/components/mapHtml';

const usual = CHARGING_SITES[0]!;
/** The page's own script: the last one, after the bundled Leaflet. */
const ownScript = (html: string) => { const all = html.split('<script>'); return all[all.length - 1]!.split('</script>')[0]!; };

describe('the map page and what operators type about their stations (C.10.7)', () => {
  afterEach(() => { replaceSites([...CHARGING_SITES]); });

  it('an address that ends a script does not end the script of the map', () => {
    const plain = buildHtml().split('</script>').length;
    replaceSites([{ ...usual, name: 'Bakery & Café "Le Phare"\u2028', address: '</script><script>window.owned = 1</script>' }]);
    const html = buildHtml();
    expect(html.split('</script>')).toHaveLength(plain);
    expect(() => new Function(ownScript(html))).not.toThrow(); // it still is a complete script
    expect(ownScript(html)).toContain('\\u003c/script>\\u003cscript>window.owned = 1');
    expect(ownScript(html)).toContain('Bakery & Café \\"Le Phare\\"\\u2028'); // nothing is lost
  });
});
