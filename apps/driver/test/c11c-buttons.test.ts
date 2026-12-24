// C.11C: everything that can be pressed says what it is. Fifty of 157 did not, "Create account" and "Stop charging" among them: a screen reader read a word, and
// nothing said that something happens there.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = path.join(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.tsx') ? [p] : []; });
/** Each <Pressable …> with what follows it. A ">" inside braces, or of an arrow, does not end the tag. */
function pressables(s: string) {
  return [...s.matchAll(/<Pressable\b/g)].map((m) => {
    let depth = 0, i = m.index + m[0].length;
    for (; i < s.length; i++) { const c = s[i]; if (c === '{') depth++; else if (c === '}') depth--; else if (c === '>' && !depth && s[i - 1] !== '=') break; }
    return { line: s.slice(0, m.index).split('\n').length, tag: s.slice(m.index, i + 1), inside: s.slice(i + 1, i + 90) };
  });
}
const all = walk(path.resolve(__dirname, '../src')).flatMap((f) => pressables(readFileSync(f, 'utf8')).map((p) => ({ ...p, at: `${path.basename(f)}:${p.line}` })));

it('every pressable has a role', () => { expect(all.length).toBeGreaterThan(150); expect(all.filter((p) => !/accessibilityRole=|\brole=/.test(p.tag)).map((p) => p.at)).toEqual([]); });
it('one that shows only a sign, or nothing, has a name', () => { expect(all.filter((p) => (/^\s*<Text[^>]*>[‹›×✕]<\/Text>/.test(p.inside) || /\/>$/.test(p.tag)) && !/accessibilityLabel=/.test(p.tag)).map((p) => p.at)).toEqual([]); });
