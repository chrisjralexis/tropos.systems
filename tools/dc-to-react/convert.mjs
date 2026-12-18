#!/usr/bin/env node
// One-time converter: design-prototype ".dc.html" template → React/TypeScript components.
//
// Usage: node tools/dc-to-react/convert.mjs <file.dc.html> <outDir>
//
// Emits:
//   <outDir>/Template.tsx      shell + shared chrome (nav, modals, toasts)
//   <outDir>/views/<View>.tsx  one component per top-level view block (sc-if value="{{ vXxx }}")
//   <outDir>/template.css      the design's global stylesheet (fonts are loaded locally)
//   <outDir>/logic.source.js   the original DCLogic class, for porting by hand
//
// The output is a STARTING POINT that preserves the design 1:1 (structure, inline
// styles, bindings). After conversion the files are maintained by hand; this tool
// is kept so the port is reproducible and reviewable, not re-run blindly.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { parseDocument } from 'htmlparser2';

const [, , src, outDir] = process.argv;
if (!src || !outDir) { console.error('usage: convert.mjs <file.dc.html> <outDir>'); process.exit(1); }
const html = readFileSync(src, 'utf8');
const tplStart = html.indexOf('<x-dc>');
const tplEnd = html.indexOf('</x-dc>');
const scriptStart = html.indexOf('<script type="text/x-dc"');
const template = html.slice(tplStart + 6, tplEnd);
const logic = html.slice(html.indexOf('>', scriptStart) + 1, html.lastIndexOf('</script>'));

const doc = parseDocument(template, { lowerCaseAttributeNames: false, recognizeSelfClosing: true, decodeEntities: true });

const ATTR = { class: 'className', for: 'htmlFor', tabindex: 'tabIndex', readonly: 'readOnly', maxlength: 'maxLength', colspan: 'colSpan', rowspan: 'rowSpan', autocomplete: 'autoComplete', autofocus: 'autoFocus', spellcheck: 'spellCheck', crossorigin: 'crossOrigin', srcset: 'srcSet' };
const VOID = new Set(['br', 'img', 'input', 'meta', 'link', 'hr']);
const BIND = /\{\{\s*([^}]+?)\s*\}\}/g;
const stats = { bindings: 0, views: [], loops: 0, ifs: 0 };

function ref(expr, scope) {
  stats.bindings++;
  const e = expr.trim();
  if (!/^[A-Za-z_$][\w$]*(\.[\w$]+)*$/.test(e)) throw new Error(`unsupported binding: ${e}`);
  const head = e.split('.')[0];
  return scope.includes(head) ? e : `v.${e}`;
}
const camel = (p) => (p.startsWith('--') ? p : p.replace(/-([a-z])/g, (_, c) => c.toUpperCase()));

function interp(str, scope) {
  // "a {{ x }} b" → `a ${v.x} b`
  if (!BIND.test(str)) return JSON.stringify(str);
  BIND.lastIndex = 0;
  const parts = [];
  let last = 0;
  for (const m of str.matchAll(BIND)) {
    parts.push(str.slice(last, m.index).replace(/[`\\$]/g, '\\$&'));
    parts.push('${' + ref(m[1], scope) + '}');
    last = m.index + m[0].length;
  }
  parts.push(str.slice(last).replace(/[`\\$]/g, '\\$&'));
  return '`' + parts.join('') + '`';
}

function styleObj(css, scope) {
  const decls = [];
  // split on ';' that are not inside parentheses or quotes
  let depth = 0, q = '', cur = '';
  for (const ch of css) {
    if (q) { if (ch === q) q = ''; cur += ch; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ';' && depth === 0) { decls.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) decls.push(cur);
  const props = decls.map((d) => d.trim()).filter(Boolean).map((d) => {
    const i = d.indexOf(':');
    const k = camel(d.slice(0, i).trim());
    const val = d.slice(i + 1).trim();
    return `${JSON.stringify(k)}: ${interp(val, scope)}`;
  });
  return `{{ ${props.join(', ')} }}`;
}

function attrs(el, scope) {
  const out = [];
  for (const [name, raw] of Object.entries(el.attribs)) {
    if (name.startsWith('hint-') || name === 'data-dc-atomics') continue;
    const jsx = ATTR[name] ?? name;
    if (name === 'style') { out.push(`style=${styleObj(raw, scope)}`); continue; }
    const whole = raw.match(/^\{\{\s*([^}]+?)\s*\}\}$/);
    if (whole) {
      const r = ref(whole[1], scope);
      if (name === 'disabled' || name === 'checked') out.push(`${jsx}={Boolean(${r})}`);
      else out.push(`${jsx}={${r}}`);
      continue;
    }
    if (BIND.test(raw)) { BIND.lastIndex = 0; out.push(`${jsx}={${interp(raw, scope)}}`); continue; }
    if (raw === '' && ['disabled', 'checked', 'readonly', 'autofocus', 'hidden', 'crossorigin'].includes(name)) { out.push(jsx); continue; }
    if (['rows', 'cols', 'colSpan', 'rowSpan', 'tabIndex', 'maxLength', 'size'].includes(jsx) && /^-?\d+$/.test(raw)) { out.push(`${jsx}={${raw}}`); continue; }
    out.push(`${jsx}=${JSON.stringify(raw)}`);
  }
  return out.length ? ' ' + out.join(' ') : '';
}

function text(t, scope) {
  if (!t.trim()) return /\n/.test(t) ? '' : '{" "}';
  const collapsed = t.replace(/\s+/g, ' ');
  if (!BIND.test(collapsed)) {
    if (/^[^{}<>]+$/.test(collapsed) && collapsed === collapsed.trim()) return collapsed;
    return `{${JSON.stringify(collapsed)}}`;
  }
  BIND.lastIndex = 0;
  const parts = [];
  let last = 0;
  for (const m of collapsed.matchAll(BIND)) {
    const lit = collapsed.slice(last, m.index);
    if (lit) parts.push(`{${JSON.stringify(lit)}}`);
    parts.push(`{${ref(m[1], scope)}}`);
    last = m.index + m[0].length;
  }
  const tail = collapsed.slice(last);
  if (tail) parts.push(`{${JSON.stringify(tail)}}`);
  return parts.join('');
}

const views = [];
function isView(el, loopDepth) {
  if (loopDepth > 0 || el.name !== 'sc-if') return null;
  const m = (el.attribs.value || '').match(/^\{\{\s*(v[A-Z]\w*)\s*\}\}$/);
  return m ? m[1] : null;
}

function emit(node, scope, ind, loopDepth) {
  const pad = '  '.repeat(ind);
  if (node.type === 'text') { const t = text(node.data, scope); return t ? pad + t : ''; }
  if (node.type === 'comment') return '';
  if (node.type !== 'tag' && node.type !== 'script' && node.type !== 'style') return '';
  const el = node;
  if (el.name === 'helmet' || el.name === 'style' || el.name === 'script') return '';
  const kids = (sc, d, dl = loopDepth) => el.children.map((c) => emit(c, sc, d, dl)).filter(Boolean).join('\n');

  if (el.name === 'sc-if') {
    stats.ifs++;
    const flag = (el.attribs.value || '').match(/^\{\{\s*([^}]+?)\s*\}\}$/)[1];
    const viewName = isView(el, loopDepth);
    if (viewName) {
      const comp = viewName.slice(1);
      const count = views.filter((x) => x.flag === viewName).length;
      const name = count ? `${comp}${count + 1}` : comp;
      views.push({ flag: viewName, name, body: kids([], 3, 0) });
      stats.views.push(name);
      return `${pad}{v.${viewName} ? <${name} v={v} /> : null}`;
    }
    return `${pad}{${ref(flag, scope)} ? (\n${pad}  <>\n${kids(scope, ind + 2)}\n${pad}  </>\n${pad}) : null}`;
  }
  if (el.name === 'sc-for') {
    stats.loops++;
    const list = el.attribs.list.match(/^\{\{\s*([^}]+?)\s*\}\}$/)[1];
    const as = el.attribs.as;
    const sc = [...scope, as];
    return `${pad}{(${ref(list, scope)} ?? []).map((${as}: any, ${as}$i: number) => (\n${pad}  <Fragment key={${as}$i}>\n${kids(sc, ind + 2, loopDepth + 1)}\n${pad}  </Fragment>\n${pad}))}`;
  }
  const a = attrs(el, scope);
  if (VOID.has(el.name)) return `${pad}<${el.name}${a} />`;
  const inner = kids(scope, ind + 1);
  if (!inner) return `${pad}<${el.name}${a}></${el.name}>`;
  return `${pad}<${el.name}${a}>\n${inner}\n${pad}</${el.name}>`;
}

const roots = doc.children.filter((n) => !(n.type === 'tag' && n.name === 'helmet'));
const shellBody = roots.map((n) => emit(n, [], 3, 0)).filter(Boolean).join('\n');
const css = (template.match(/<style>([\s\S]*?)<\/style>/) || [, ''])[1].trim();

const HEADER = (what) => `// ${what}
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */`;

mkdirSync(path.join(outDir, 'views'), { recursive: true });
for (const vw of views) {
  writeFileSync(path.join(outDir, 'views', `${vw.name}.tsx`), `${HEADER(`View: ${vw.name}`)}
import { Fragment } from 'react';
import type { V } from '../types';

export function ${vw.name}({ v }: { v: V }) {
  return (
    <>
${vw.body}
    </>
  );
}
`);
}
writeFileSync(path.join(outDir, 'Template.tsx'), `${HEADER('Shell: chrome, navigation, modals and toasts')}
import { Fragment } from 'react';
import type { V } from './types';
${views.map((x) => `import { ${x.name} } from './views/${x.name}';`).join('\n')}

export function Template({ v }: { v: V }) {
  return (
    <>
${shellBody}
    </>
  );
}
`);
writeFileSync(path.join(outDir, 'template.css'), `/* Global styles from the design (helmet). Fonts are self-hosted: see main.tsx. */\n${css}\n`);
writeFileSync(path.join(outDir, 'logic.source.js'), logic);
console.log(JSON.stringify({ ...stats, views: stats.views.length, viewNames: stats.views }, null, 0));
