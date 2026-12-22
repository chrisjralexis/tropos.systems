// C.9.2.7, C.9.4.9, C.10: a figure is shown only when the evidence it cites contains it, with its value, sign, unit or
// currency, and date. Since C.10 every sentence of an AI answer is written by Tropos (ai-statements.ts), so this is a
// second, independent check on Tropos's own wording: a mistake in a sentence template is refused, not shown.
import type { Evidence } from './intelligence';

/** Evidence that describes the request (the period) and may support any statement without being cited. */
const isContext = (e: Evidence) => e.ref.startsWith('context:');

// ── Units and currencies ──
type Family = 'percent' | 'energy' | 'power' | 'specific' | 'time' | 'mass' | 'irradiation' | 'none' | 'count' | `money:${string}` | `other:${string}`;
const UNITS: [RegExp, Family, number][] = [
  [/^kwh\/kwp$/, 'specific', 1], [/^kwh\/m[2²]$/, 'irradiation', 1],
  [/^(%|percent|per cent)$/, 'percent', 1], [/^(ratio|fraction)$/, 'percent', 100],
  [/^gwh$/, 'energy', 1e6], [/^mwh$/, 'energy', 1000], [/^kwh$/, 'energy', 1], [/^wh$/, 'energy', 0.001],
  [/^mwp?$/, 'power', 1000], [/^kwp?$/, 'power', 1], [/^w$/, 'power', 0.001],
  [/^(d|days?)$/, 'time', 24], [/^(h|hours?)$/, 'time', 1], [/^(min|minutes?)$/, 'time', 1 / 60],
  [/^(t|tonnes?)( ?co2e?)?$/, 'mass', 1000], [/^kg( ?co2e?)?$/, 'mass', 1], [/^(count|cycles?)$/, 'count', 1],
];
const CURRENCY: Record<string, string> = { 'ec$': 'XCD', xcd: 'XCD', 'us$': 'USD', usd: 'USD', 'bds$': 'BBD', 'bb$': 'BBD', bbd: 'BBD', 'tt$': 'TTD', ttd: 'TTD', 'j$': 'JMD', jmd: 'JMD', 'c$': 'CAD', cad: 'CAD', '£': 'GBP', gbp: 'GBP', '€': 'EUR', eur: 'EUR', '$': '?', dollars: '?', dollar: '?' };
const plainUnit = (u: string) => u.trim().toLowerCase().replace(/₂/g, '2').replace(/\s+/g, ' ');
function familyOf(unit: string | null | undefined): { family: Family; scale: number } {
  const u = plainUnit(unit ?? '');
  if (!u) return { family: 'none', scale: 1 };
  if (CURRENCY[u]) return { family: `money:${CURRENCY[u]}`, scale: 1 };
  for (const [re, family, scale] of UNITS) if (re.test(u)) return { family, scale };
  return { family: `other:${u}`, scale: 1 };
}

// ── Reading figures and dates ──
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MON = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATE_RE = new RegExp(`\\b(\\d{4})-(\\d{2})-(\\d{2})(?:T[\\d:.]+Z?)?\\b|\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MON}\\.?(?:,?\\s+(\\d{4}))?\\b|\\b${MON}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b|\\b${MON}\\s+(\\d{4})\\b`, 'gi');
type DateClaim = { y: number | null; m: number; d: number | null };
const monthNo = (s: string) => MONTHS.findIndex((m) => m.startsWith(s.toLowerCase().slice(0, 3))) + 1;
/** Dates in the text, and the text without them (so that their digits are not read as figures). */
function takeDates(text: string): { dates: DateClaim[]; rest: string } {
  const dates: DateClaim[] = [];
  const rest = text.replace(DATE_RE, (_m, y1, m1, d1, d2, mo2, y2, mo3, d3, y3, mo4, y4) => {
    if (y1) dates.push({ y: +y1, m: +m1, d: +d1 });
    else if (mo2) dates.push({ y: y2 ? +y2 : null, m: monthNo(mo2), d: +d2 });
    else if (mo3) dates.push({ y: y3 ? +y3 : null, m: monthNo(mo3), d: +d3 });
    else if (mo4) dates.push({ y: +y4, m: monthNo(mo4), d: null });
    return ' ';
  });
  return { dates, rest };
}
const plain = (s: string) => s
  .replace(/(\d),(?=\d{3}(?!\d))/g, '$1')                                        // thousands separators
  .replace(/\bCO(?:2|₂)(e?)\b/gi, 'CO$1')                                        // the 2 in CO2 is not a figure
  .replace(/CO₂/gi, 'CO')
  .replace(/\b(?:IEC|IEEE|ISO|EN|UL|NFPA|AS\/NZS)\s?\d+(?:[-–.:]\d+)*/g, 'standard') // neither is the number of a standard
  .replace(/[−–](?=\d)/g, '-');
const NUM_RE = /(?:(EC\$|US\$|BDS\$|BB\$|TT\$|J\$|C\$|\$|£|€|XCD|USD|BBD|TTD|JMD|CAD|GBP|EUR)\s*)?(?<![\w.])([-+](?=\d))?(\d+(?:\.\d+)?)(?:\s*-?\s*(%|percent\b|per cent\b|kWh\/kWp|kWh\/m²|kWh\/m2|GWh\b|MWh\b|kWh\b|Wh\b|MWp?\b|kWp?\b|days?\b|hours?\b|minutes?\b|min\b|h\b|d\b|kg\b|tonnes?\b|t\b|XCD\b|USD\b|BBD\b|TTD\b|JMD\b|CAD\b|GBP\b|EUR\b|dollars?\b|weeks?\b|months?\b|years?\b|cycles?\b|°C|kVA\b))?/gi;
export interface Figure { raw: string; n: string; sign: '-' | '+' | ''; unit: string | null; at: number }
function figuresIn(text: string): Figure[] {
  return [...text.matchAll(NUM_RE)].map((m) => ({ raw: m[0].trim(), n: m[3]!, sign: (m[2] ?? '') as Figure['sign'], unit: m[1] ?? m[4] ?? null, at: m.index! }));
}
const DOWN = /\b(below|lower|less|under|short(?:fall|age)?|down|behind|deficit|worse|reduction|decrease[ds]?|underperform\w*)\b/i;
const UP = /\b(above|higher|more|over|up|ahead|surplus|better|increase[ds]?|exceed\w*|outperform\w*)\b/i;
const ABOUT = /\b(about|around|approximately|approx|roughly|nearly|almost|some)\b|~/i;

type Known = { v: number; family: Family; scale: number; origin: 'value' | 'label'; deviation: boolean };
function knownValues(cited: Evidence[]): Known[] {
  const out: Known[] = [];
  const fromText = (t: string, origin: Known['origin'], unit?: string | null) => {
    for (const f of figuresIn(takeDates(plain(t)).rest)) out.push({ v: Number(`${f.sign === '-' ? '-' : ''}${f.n}`), ...familyOf(f.unit ?? unit), origin, deviation: false });
  };
  for (const e of cited) {
    if (typeof e.value === 'number') out.push({ v: e.value, ...familyOf(e.unit), origin: 'value', deviation: /deviation|difference|change|variance/i.test(e.label) });
    else if (typeof e.value === 'string') fromText(e.value, 'value', e.unit);
    if (e.note) fromText(e.note, 'value');
    fromText(e.label, 'label');
  }
  return out;
}
function supports(f: Figure, k: Known, text: string): boolean {
  const dec = (f.n.split('.')[1] ?? '').length, x = Number(f.n), c = familyOf(f.unit);
  const zeros = dec ? 0 : /0*$/.exec(f.n)![0].length;
  const same = (v: number) => {
    if (Math.abs(Number(v.toFixed(dec)) - x) < 1e-9 || Math.abs(v - x) < 1e-9) return true;
    // "about 32,000 kWh" for 32,372.7: rounded to the zeros written, said to be approximate, and within 2 %.
    const p = 10 ** zeros;
    return zeros > 0 && ABOUT.test(text) && Math.round(v / p) * p === x && Math.abs(v - x) <= 0.02 * Math.abs(v);
  };
  /** The sign belongs to the claim: "3.58 % below" is −3.58 %, "3.58 % above" and "+3.58 %" are not. */
  const signed = (v: number) => {
    if (f.sign === '-') return v < 0 && same(-v);
    if (v < 0) return f.sign === '' && DOWN.test(text) && !UP.test(text.replace(DOWN, '')) && same(-v);
    return !(k.deviation && DOWN.test(text) && !UP.test(text)) && same(v);
  };
  if (k.origin === 'label') return (c.family === 'none' || c.family === 'time') && (k.family === c.family || k.family === 'none') && signed(k.v * (k.scale / c.scale));
  if (c.family === 'none') {
    if (k.family === 'none' || k.family === 'count') return signed(k.v);
    if (k.family === 'percent') return signed((k.v * k.scale) / 100);           // 81 % written as 0.81
    return false;                                                                // energy, money, … need their unit
  }
  if (c.family === 'percent') return (k.family === 'percent' && signed(k.v * k.scale)) || (k.family === 'none' && Math.abs(k.v) <= 2 && signed(k.v * 100));
  return !c.family.endsWith('?') && k.family === c.family && signed(k.v * (k.scale / c.scale));
}
/** Figures in `statement` that none of `cited` supports (value, sign and compatible unit, at the precision written). */
export function unsupportedFigures(statement: string, cited: Evidence[]): string[] {
  const { dates, rest } = takeDates(plain(statement));
  const known = knownValues(cited);
  const bad = figuresIn(rest).filter((f) => !known.some((k) => supports(f, k, rest))).map((f) => f.n);
  const given = cited.flatMap((e) => takeDates(plain(`${e.label} ${typeof e.value === 'string' ? e.value : ''} ${e.note ?? ''}`)).dates);
  const dateOk = (d: DateClaim) => (d.d == null ? given.length > 0 && given.every((g) => g.m === d.m && g.y === d.y) : given.some((g) => g.m === d.m && g.d === d.d && (d.y == null || g.y == null || g.y === d.y)));
  return [...bad, ...dates.filter((d) => !dateOk(d)).map((d) => `${d.y ?? '----'}-${d.m}-${d.d ?? '--'}`)];
}
