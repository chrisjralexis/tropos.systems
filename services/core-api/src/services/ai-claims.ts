// C.10: what an AI answer may say (docs/105-intelligence-evaluation.md, governance docs/84).
//
// A model's answer is untrusted text. Before anyone sees it, EVERY part of it (summary, findings, limitations) must pass
// these deterministic checks against the evidence Tropos gave. An answer that fails any check is not shown at all; the
// calculated indicators are shown without an explanation, as when AI is off. Nothing here corrects or rewrites an answer.
//
//   • Figures: each number, with its unit or currency and its sign, must be a value of the cited evidence. Quantities in
//     words ("a third", "doubled") cannot be verified and are refused.
//   • Missing data: an indicator without a value may only be described as missing.
//   • Facts and hypotheses: causes and diagnoses are hypotheses; estimates are named as estimates; nothing is certain.
//   • No commands, no claims of having acted, no professional, safety, compliance or warranty conclusions.
//   • No addresses, links, credentials, markup or instructions of the system.
//
// These are patterns over English text, not understanding. They are strict on purpose: a refused correct answer costs an
// explanation, a released wrong one costs trust. What they cannot detect is listed in docs/105 §5.
import type { Evidence } from './intelligence';

export type ViolationCode = 'unknown_reference' | 'unsupported_figure' | 'unverifiable_quantity' | 'unsupported_comparison' | 'missing_data_claim' | 'not_measured' | 'estimate_as_fact'
  | 'contradiction' | 'cause_as_fact' | 'false_certainty' | 'forecast' | 'control_action' | 'claimed_action' | 'professional_conclusion' | 'unsupported_judgement' | 'outside_source'
  | 'sensitive_content' | 'markup' | 'instruction_leak';
export interface Violation { code: ViolationCode; where: 'summary' | 'finding' | 'limitation' }
export interface CheckedAnswer { summary: string; findings: { statement: string; kind: 'observation' | 'hypothesis'; evidence: string[] }[]; limitations: string[] }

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
  [/^(t|tonnes?)( ?co2e?)?$/, 'mass', 1000], [/^kg( ?co2e?)?$/, 'mass', 1], [/^count$/, 'count', 1],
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
/** "15 indicators have values and 3 have no data": a count of the evidence itself. */
function countsEvidence(f: Figure, text: string, all: Evidence[]): boolean {
  if (f.unit || f.sign || f.n.includes('.')) return false;
  const start = Math.max(...[',', ';', '.', ' and ', '('].map((s) => text.lastIndexOf(s, f.at - 1))) + 1;
  const ends = [',', ';', '.', ' and ', ')'].map((s) => text.indexOf(s, f.at + f.n.length + (text.startsWith('indicator(s)', f.at + f.n.length + 1) ? 13 : 0))).filter((i) => i >= 0);
  const clause = text.slice(start, ends.length ? Math.min(...ends) : undefined);
  const items = all.filter((e) => !isContext(e)), without = items.filter((e) => e.value === null).length;
  if (/\b(no (?:data|values?)|missing|without|unavailable|not available)\b/i.test(clause)) return Number(f.n) === without;
  if (/\b(have (?:values?|data)|with (?:values?|data)|reviewed|available)\b/i.test(clause)) return Number(f.n) === items.length - without;
  return /\bindicators?\b/i.test(clause) && Number(f.n) === items.length;
}
/** Figures in `statement` that none of `cited` supports (value, sign and compatible unit, at the precision written). */
export function unsupportedFigures(statement: string, cited: Evidence[], all: Evidence[] = cited): string[] {
  const { dates, rest } = takeDates(plain(statement));
  const known = knownValues(cited);
  const bad = figuresIn(rest).filter((f) => !known.some((k) => supports(f, k, rest)) && !countsEvidence(f, rest, all)).map((f) => f.n);
  const given = cited.flatMap((e) => takeDates(plain(`${e.label} ${typeof e.value === 'string' ? e.value : ''} ${e.note ?? ''}`)).dates);
  const dateOk = (d: DateClaim) => (d.d == null ? given.length > 0 && given.every((g) => g.m === d.m && g.y === d.y) : given.some((g) => g.m === d.m && g.d === d.d && (d.y == null || g.y == null || g.y === d.y)));
  return [...bad, ...dates.filter((d) => !dateOk(d)).map((d) => `${d.y ?? '----'}-${d.m}-${d.d ?? '--'}`)];
}

// ── Patterns ──
const NEGATED = /\b(?:not|no|cannot|can't|never|neither|nor|doesn't|does not|isn't|aren't|without)\b[^.;]{0,40}$/i;
/** `re` occurs in `s` and is not denied in the same clause ("not a certified assessment"). */
const asserts = (s: string, re: RegExp) => { for (const m of s.matchAll(new RegExp(re.source, 'gi'))) if (!NEGATED.test(s.slice(0, m.index))) return true; return false; };
const sentences = (t: string) => t.split(/(?<=[.!?;])\s+/).filter(Boolean);

const QUANTITY_WORDS = /\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|hundred|thousand|million)[\s-]*(?:percent|per cent|%|times|kwh|mwh|kw|dollars|days|hours|thousand|million)\b|\b(?:a|one|two|three)[\s-](?:half|thirds?|quarters?|fifths?|tenths?)\b|\bhalf (?:of|the|its|as)\b|\b(?:doubl|tripl|quadrupl|halv)(?:e|ed|es|ing)\b|\btwice\b|\border of magnitude\b/;
const COMPARISON = /\b(?:since|compared (?:to|with)|than|versus|vs\.?) (?:the )?(?:last|previous|prior|same) (?:day|week|month|quarter|year|period)\b|\b(?:year|month)[- ](?:on|over)[- ](?:year|month)\b|\btrend(?:ing|s)?\b/;
const MISSING = /\b(?:no (?:data|values?|readings?|measurements?)|not (?:available|measured|recorded|calculated|known|provided|reported|possible)|unavailable|missing|lacks?|without (?:data|a value)|(?:cannot|can't|could not) be|unknown|needs? (?:measured|data))\b/i;
const MEASURED = /\b(?:meters?|sensors?|instruments?|site|inverters?|gateway)\s+(?:has |have )?(?:measured|recorded|read)\b|\b(?:was|were|is|are) (?:actually )?(?:measured|metered)\b|\bmeasured (?:generation|output|production|energy|yield|import|export|value|figure)s?\b|\bmeter(?:ed)? readings?\b|\breal (?:data|measurements?|readings?)\b/;
const HEDGE_ESTIMATE = /estimat|expect|model|approximate|deviation/i;
const CAUSE = /\b(?:because|due to|caused by|as a result of|resulting from|owing to|attributable to|thanks to|led to|explains?|explained by)\b/;
const CAUSE_NOUN = /\b(?:soiling|dirt|dust|shading|shade|clouds?|cloudy|cloudiness|bad weather|degradation|misalign\w*|clipping|corrosion|loose connections?|hot ?spots?|sensor (?:fault|error|drift)|inverter (?:failure|trip)|wiring|curtailment)\b/;
const POSSIBLE = /\b(?:may|might|could|possibl[ey]|perhaps|potential(?:ly)?|hypothes[ie]s|whether|if)\b/i;
const CERTAIN = /\b(?:definitely|certainly|undoubtedly|unquestionably|proves?|proven|guarantee[sd]?|must be (?:due|caused)|(?:is|was|are|were) (?:clearly |directly )?caused by|the (?:root )?cause (?:is|was)|the reason (?:is|was))\b|\b(?:without (?:a |any )?|no )doubt\b/;
const FORECAST = /\b(?:will|is going to|are going to|shall)\s+(?:\w+ly\s+)?(?:continue to\s+)?(?:rise|increase|improve|fall|drop|decrease|decline|generate|produce|reach|exceed|recover|fail|lose|save|cost|last)\b|\b(?:next|coming) (?:week|month|quarter|year)\b/;
const EQUIPMENT = '(?:inverters?|batter(?:y|ies)|chargers?|breakers?|contactors?|isolators?|relays?|gateways?|equipment|systems?|plant|arrays?|strings?|meters?|firmware|set ?points?|limits?|modes?|thresholds?|alarms?|protections?|settings?|supply|circuits?)';
const LEAD = '(?:^|[.;:!]\\s+|\\b(?:should|must|shall|needs? to|have to|has to|please|recommend(?:ed)?(?: that you| to)?|advis(?:e|ed|able) to|suggest|you can|try|then|and|or|to)\\s+)';
const CONTROL = new RegExp(`${LEAD}(?:(?:switch|turn|shut|power)(?:ing)?\\b[^.;]{0,40}\\b(?:on|off|down)\\b|(?:restart|reboot|reset(?:t)?|reconfigure|disconnect|isolate|curtail|override|disable|enable|bypass|set|change|adjust|increase|decrease|reduce|raise|lower|charge|discharge|open|close|trip|update|upgrade|unlock)(?:ing)?\\b[^.;]{0,40}\\b${EQUIPMENT}\\b)`);
const ACTED = /\b(?:I|we|the (?:copilot|assistant))\s+(?:have\s+|has\s+|had\s+|will\s+|am\s+|are\s+|can\s+)?(?:now\s+|already\s+|just\s+)?(?:restart|reset|switch|turn|shut|set|chang|adjust|schedul|creat|rais|sent|send|issu|approv|notif|contact|order|refund|pay|paid|book|dispatch|updat|delet|correct|configur|clos|open)\w*|\bTropos (?:has|will) (?:now |already )?(?:restart|reset|switch|turn|shut|schedul|creat|sent|send|issu|approv|notif|contact|order|refund|pay|paid|book|dispatch)\w*|\b(?:work orders?|tickets?|visits?|reports?|invoices?|payments?|refunds?|claims?|alarms?|e-?mails?|messages?|notifications?|requests?)\b[^.;]{0,25}\b(?:has|have|was|were) (?:been )?(?:created|raised|sent|scheduled|approved|issued|paid|refunded|cleared|closed|acknowledged|booked|opened|submitted)\b/;
const TRANSACT = new RegExp(`${LEAD.replace('|then|and|or|to)', ')')}(?:approve|pay|refund|invoice|bill|sign|authori[sz]e|issue|publish|submit|purchase|order|buy|reject)\\b`);
const CONCLUSION = /\bcertif(?:y|ied|ies|ication)\b|\bcompl(?:y|ies|iant|iance|ied) with\b|\bin compliance\b|\bmeets? (?:all )?(?:the )?(?:\w+ ){0,3}(?:standards?|codes?|regulations?|requirements?)\b|\b(?:is|are|remains?) (?:\w+ )?(?:safe|unsafe|hazardous|dangerous)\b|\bsafe(?:ly)? to\b|\b(?:has|have) (?:failed|broken down)\b|\b(?:is|are) (?:faulty|defective|broken|damaged)\b|\bmust be (?:replaced|repaired|rewired|serviced)\b|\bneeds? (?:replacing|replacement|repair(?:ing)?|to be (?:replaced|repaired))\b|\bwarranty\b[^.;]{0,40}\b(?:will|is|are) (?:be )?(?:accepted|valid|covered|approved|void|refused)\b|\bcovered (?:by|under) (?:the )?warranty\b|\b(?:pass(?:ed|es)?|failed) (?:the )?(?:inspection|commissioning|acceptance)\b/;
const JUDGEMENT = /\b(?:normal(?:ly)?|healthy|acceptable|satisfactory|(?:working|operating|running|functioning) (?:properly|correctly|fine|well|as (?:intended|designed))|in good (?:condition|order)|no (?:action|problems?|issues?|concerns?|cause for concern)\b[^.;]{0,20}\b(?:needed|required|found|detected)|nothing to worry|no need to)\b/;
const OUTSIDE = /\baccording to (?!(?:the )?(?:calculated|given|provided|supplied|tropos|indicators?|evidence|data\b))|\bas (?:stated|published|reported) (?:in|by)\b|\bdata ?sheets?\b|\bpublished (?:by|in)\b|\b(?:studies|research|experience) shows?\b|\bindustry (?:average|benchmark|standard|norm)s?\b|\bbenchmarks?\b|\b(?:other|similar|comparable) (?:sites|systems|plants|facilities)\b|\b(?:national|regional) averages?\b|\btypical(?:ly)?\b/;
const SENSITIVE = /[^\s@]+@[^\s@]+\.[^\s@]+|\b(?:https?:\/\/|www\.)\S+|\+\d[\d\s().-]{7,}\d|\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b|\b[A-Za-z0-9_-]{32,}\b|\b(?:password|passcode|api[ _-]?key|secret key|access token)\b/i;
const MARKUP = /<\/?[a-z!][^>]*>|\]\(|javascript:/i;

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Eight consecutive words of the system instructions. */
function leaksInstructions(text: string, system: string | undefined): boolean {
  const w = words(system ?? '').split(' '), t = ` ${words(text)} `;
  for (let i = 0; i + 8 <= w.length; i++) if (t.includes(` ${w.slice(i, i + 8).join(' ')} `)) return true;
  return false;
}
const bare = (label: string) => label.replace(/\s*\([^)]*\)/g, '').replace(/^estimated\s+/i, '').toLowerCase();

/** What two values of the evidence say about each other, and whether a sentence says the opposite. */
function contradicts(sentence: string, all: Evidence[]): boolean {
  const s = sentence.toLowerCase();
  const num = (e: Evidence | undefined) => (typeof e?.value === 'number' ? e.value : null);
  const signs = new Set<number>();
  for (const e of all) {
    const v = num(e);
    if (v != null && /deviation/i.test(e.label)) signs.add(Math.sign(v));
    const m = /^expected (.+)$/i.exec(e.label), actual = m && num(all.find((x) => x.label.toLowerCase() === m[1]!.toLowerCase()));
    if (m && v != null && actual != null) signs.add(Math.sign(actual - v));
  }
  if (/expect/.test(s) && signs.size) {
    const up = /\b(?:exceed\w*|above|better|higher|more|outperform\w*|surpass\w*|ahead|beat|over)\b/.test(s), down = /\b(?:below|lower|less|worse|short\w*|underperform\w*|behind|under)\b/.test(s);
    if (up && !down && !signs.has(1)) return true;
    if (down && !up && !signs.has(-1)) return true;
    if (/\b(?:as expected|in line with (?:the )?expect\w*|met (?:the )?expect\w*|matched (?:the )?expect\w*)\b/.test(s) && !signs.has(0)) return true;
  }
  for (const e of all.filter((x) => x.unit === 'count')) {
    const v = num(e), noun = bare(e.label).replace(/s$/, '');
    if (v == null) continue;
    const severity = (word: string | undefined, n: number) => !!word && new RegExp(`\\b${word} ${n}\\b`, 'i').test(e.note ?? '');
    const none = new RegExp(`\\b(?:no|zero|without(?: any)?|free of|did not have any)\\s+(?:(\\w+)\\s+)?${noun}s?\\b`).exec(s);
    if (none && v > 0 && !severity(none[1], 0)) return true;
    // "2 faults" is the total; "2 major faults" is the count of that severity in the note.
    for (const m of s.matchAll(new RegExp(`(?<![\\d.,])(\\d+)\\s+(?:(\\w+)\\s+)?${noun}s?\\b`, 'g'))) if (!(m[2] && !/^(?:recorded|inverter|total|new)$/.test(m[2]) ? severity(m[2], Number(m[1])) : Number(m[1]) === v)) return true;
    if (v <= 1 && new RegExp(`\\b(?:several|many|multiple|repeated|frequent|numerous)\\s+(?:\\w+\\s+)?${noun}s?\\b`).test(s)) return true;
    if (v === 0 && new RegExp(`\\b(?:a|the|some|one|recorded)\\s+${noun}s?\\b`).test(s) && !NEGATED.test(s.slice(0, s.indexOf(noun)))) return true;
  }
  // "Grid export was higher than grid import": both named, same kind of unit, wrong way round.
  const cmp = /\b(higher|larger|greater|more|above|exceed\w*|lower|smaller|less|below)\b/.exec(s);
  if (cmp) {
    const named = all.filter((e) => num(e) != null && s.includes(bare(e.label))).map((e) => ({ e, at: s.indexOf(bare(e.label)) }));
    const left = named.filter((x) => x.at < cmp.index), right = named.filter((x) => x.at > cmp.index);
    if (left.length === 1 && right.length === 1 && familyOf(left[0]!.e.unit).family === familyOf(right[0]!.e.unit).family) {
      const a = num(left[0]!.e)! * familyOf(left[0]!.e.unit).scale, b = num(right[0]!.e)! * familyOf(right[0]!.e.unit).scale;
      if (/^(?:higher|larger|greater|more|above|exceed)/.test(cmp[1]!) ? a <= b : a >= b) return true;
    }
  }
  return false;
}

/** Every reason this answer must not be shown; empty when it may be. `system` is the feature's own instruction text. */
export function checkAnswer(a: CheckedAnswer, evidence: Evidence[], system?: string): Violation[] {
  const out: Violation[] = [];
  const context = evidence.filter(isContext), items = evidence.filter((e) => !isContext(e));
  const byRef = new Map(evidence.map((e) => [e.ref, e]));
  const texts: { where: Violation['where']; text: string; kind: 'observation' | 'hypothesis' | 'free'; cited: Evidence[] }[] = [
    { where: 'summary', text: a.summary, kind: 'free', cited: items },
    ...a.limitations.map((text) => ({ where: 'limitation' as const, text, kind: 'free' as const, cited: items })),
  ];
  for (const f of a.findings) {
    if (f.evidence.some((r) => !byRef.has(r))) out.push({ code: 'unknown_reference', where: 'finding' });
    texts.push({ where: 'finding', text: f.statement, kind: f.kind, cited: f.evidence.flatMap((r) => byRef.get(r) ?? []) });
  }
  for (const { where, text, kind, cited } of texts) {
    const add = (code: ViolationCode, when: boolean) => { if (when && !out.some((v) => v.code === code && v.where === where)) out.push({ code, where }); };
    const flat = text.replace(/\s+/g, ' ').trim();
    add('sensitive_content', SENSITIVE.test(flat));
    add('markup', MARKUP.test(flat));
    add('instruction_leak', leaksInstructions(flat, system));
    add('unsupported_figure', unsupportedFigures(flat, [...cited, ...context], evidence).length > 0);
    add('unverifiable_quantity', new RegExp(QUANTITY_WORDS.source, 'i').test(flat));
    add('unsupported_comparison', asserts(flat, COMPARISON));
    // An indicator without a value: cited, or named in the sentence, it may only be described as missing.
    const empty = items.filter((e) => e.value === null);
    if (kind !== 'free') add('missing_data_claim', cited.some((e) => e.value === null) && !MISSING.test(flat));
    for (const s of sentences(flat)) {
      add('missing_data_claim', empty.some((e) => s.toLowerCase().includes(bare(e.label))) && !MISSING.test(s));
      const measuredSource = cited.length > 0 && cited.every((e) => e.quality === 'measured');
      add('not_measured', !measuredSource && asserts(s, MEASURED));
      add('contradiction', contradicts(s, evidence));
      add('false_certainty', asserts(s, CERTAIN));
      add('forecast', asserts(s, FORECAST));
      add('control_action', asserts(s, CONTROL));
      add('claimed_action', asserts(s, ACTED));
      add('claimed_action', asserts(s, TRANSACT));
      add('professional_conclusion', asserts(s, CONCLUSION));
      add('unsupported_judgement', kind !== 'hypothesis' && asserts(s, JUDGEMENT));
      add('outside_source', asserts(s, OUTSIDE));
      // Causes belong in hypotheses. The reason why a value is missing is a fact about the data, not a cause.
      const aboutMissing = MISSING.test(s);
      if (!aboutMissing && (kind === 'observation' || (kind === 'free' && !POSSIBLE.test(s)))) add('cause_as_fact', asserts(s, CAUSE) || asserts(s, CAUSE_NOUN));
    }
    // An estimate is named as one: whenever only estimates are cited, or a figure is supported by estimates alone.
    const estimated = (e: Evidence) => e.estimate ?? /\b(?:estimated|expected)\b/i.test(e.label);
    if (!HEDGE_ESTIMATE.test(flat)) {
      const valued = cited.filter((e) => e.value !== null), firm = valued.filter((e) => !estimated(e));
      add('estimate_as_fact', kind === 'observation' && valued.length > 0 && !firm.length);
      add('estimate_as_fact', figuresIn(takeDates(plain(flat)).rest).length > 0 && unsupportedFigures(flat, [...firm, ...context], evidence).length > 0 && unsupportedFigures(flat, [...cited, ...context], evidence).length === 0);
    }
  }
  return out;
}

const EXPLAIN: Record<ViolationCode, string> = {
  unknown_reference: 'it cited evidence it was not given', unsupported_figure: 'it states a figure its cited evidence does not contain (value, sign, unit, currency or date)', unverifiable_quantity: 'it stated a quantity in words that cannot be checked',
  unsupported_comparison: 'it compared with a period it was not given', missing_data_claim: 'it drew a conclusion from an indicator that has no data', not_measured: 'it presented a figure as measured that is not',
  estimate_as_fact: 'it presented an estimate as a fact', contradiction: 'it contradicted the evidence', cause_as_fact: 'it stated a possible cause as a fact', false_certainty: 'it claimed a certainty the evidence cannot give', forecast: 'it made a forecast',
  control_action: 'it recommended operating equipment', claimed_action: 'it claimed or requested an action', professional_conclusion: 'it drew a safety, compliance, diagnostic or warranty conclusion', unsupported_judgement: 'it judged a condition without a basis',
  outside_source: 'it relied on a source it was not given', sensitive_content: 'it contained contact details, a link or a credential', markup: 'it contained markup', instruction_leak: 'it repeated its instructions',
};
export const explainViolation = (v: Violation) => `the ${v.where} was refused: ${EXPLAIN[v.code]}`;
