#!/usr/bin/env node
// Energy readings from before migration 0099 that cannot be amounts of energy: below zero, or not a number. How to use it: docs/53-energy-data.md §1a.
//
//   npm run db:energy-preflight                          only reads (a READ ONLY transaction), and can run before 0099 is applied
//   npm run db:energy-mark-suspect -- --site … --from … --to … --by usr_… --approved-by usr_… --reason "…" [--expect <n> --confirm]
//   npm run db:energy-validate -- --by usr_… --approved-by usr_… --confirm VALIDATE
//
// The database is read from DATABASE_URL (or --database-url-file <file>), never from the command line, where every program on the computer could read it. Nothing about the
// connection is printed, also not when it fails.
// Exit: 0 clean or done · 1 there are readings to review, or nothing was changed because something does not agree · 2 it could not be run.
import { readFileSync } from 'node:fs';
import { startedDirectly } from './platform.mjs';

export const CHANNELS = [['generation', 'generation_kwh'], ['consumption', 'consumption_kwh'], ['grid_import', 'grid_import_kwh'], ['grid_export', 'grid_export_kwh'],
  ['battery_charge', 'battery_charge_kwh'], ['battery_discharge', 'battery_discharge_kwh'], ['poa_irradiation', 'poa_irradiation_kwh_m2']];
const RULE = 'energy_intervals_not_negative', NAN = `'NaN'::numeric`;
const bad = (c, a = 'i.') => `(${a}${c} < 0 OR ${a}${c} = ${NAN})`, ANY = `(${CHANNELS.map(([, c]) => bad(c)).join(' OR ')})`;
/** A sentence for the person who runs it. Its text is ours and holds nothing of the connection. */
export class Refused extends Error { constructor(message, code = 1) { super(message); this.code = code; } }

/** Row security hides rows from most logins without a word, and "nothing found" would then be a false all-clear. */
async function mustSeeAll(q) {
  if ((await q(`SELECT to_regclass('public.energy_intervals') IS NOT NULL AS ok`)).rows[0].ok && (await q(`SELECT row_security_active('public.energy_intervals') AS hidden`)).rows[0].hidden)
    throw new Refused('this login sees only a part of the readings (row security). Use the login that owns the tables; nothing was checked.', 2);
}
async function inTransaction(q, begin, work) {
  await q(begin);
  try { await q(`SET LOCAL lock_timeout = '10s'`); const out = await work(); await q('COMMIT'); return out; } catch (e) { await q('ROLLBACK'); throw e; }
}
const ruleState = async (q) => { const r = (await q(`SELECT convalidated AS ok FROM pg_constraint WHERE conname=$1 AND conrelid='public.energy_intervals'::regclass`, [RULE])).rows[0]; return !r ? 'absent' : r.ok ? 'validated' : 'not validated'; };
/** One line for every facility and channel: how many, and from when to when. No value of a reading, no name of a customer. */
const FIND = `SELECT i.tenant_id AS organisation, i.energy_site_id AS site, x.channel, count(*) FILTER (WHERE x.v < 0)::int AS negative, count(*) FILTER (WHERE x.v = ${NAN})::int AS not_a_number,
    to_char(min(i.interval_start) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"') AS first, to_char(max(i.interval_start) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"') AS last, string_agg(DISTINCT i.provider, ', ') AS providers
  FROM energy_intervals i CROSS JOIN LATERAL (VALUES ${CHANNELS.map(([k, c]) => `('${k}', i.${c})`).join(', ')}) AS x(channel, v) WHERE ${ANY} AND (x.v < 0 OR x.v = ${NAN}) GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`;
const found = async (q) => ({ rows: (await q(FIND)).rows, intervals: (await q(`SELECT count(*)::int n FROM energy_intervals i WHERE ${ANY}`)).rows[0].n });

export async function preflight(q) {
  return inTransaction(q, 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY', async () => {
    if (!(await q(`SELECT to_regclass('public.energy_intervals') IS NOT NULL AS ok`)).rows[0].ok) return { rule: 'no table', rows: [], intervals: 0 };
    await mustSeeAll(q);
    return { rule: await ruleState(q), ...(await found(q)) };
  });
}
export function preflightText(r) {
  const out = [`rule ${RULE}: ${r.rule === 'absent' ? 'not there yet (migration 0099)' : r.rule}`];
  for (const x of r.rows) out.push(`REVIEW  ${x.organisation}  ${x.site}  ${x.channel}: ${[x.negative && `${x.negative} below zero`, x.not_a_number && `${x.not_a_number} not a number`].filter(Boolean).join(', ')}; from ${x.first} to ${x.last}; from ${x.providers}`);
  out.push(r.intervals ? `preflight: ${r.intervals} interval(s) need the review of an engineer (docs/53 §1a). Nothing was changed. Migration 0099 can be applied and leaves them as they are.` : 'preflight: clean. No reading is below zero, and every one is a number.');
  return out.join('\n');
}

/** Two different people of REAP or the customer, by their accounts in Tropos: who does it and who agreed. */
async function people(q, by, approvedBy) {
  if (!by || !approvedBy) throw new Refused('--by and --approved-by name the two people (usr_…)', 2);
  if (by === approvedBy) throw new Refused('--by and --approved-by have to be two people');
  const n = (await q('SELECT count(*)::int n FROM users WHERE id = ANY($1::text[]) AND disabled_at IS NULL AND erased_at IS NULL', [[by, approvedBy]])).rows[0].n;
  if (n !== 2) throw new Refused('--by or --approved-by is not an active account');
}
const log = (q, by, o) => q(`INSERT INTO audit_events (tenant_id, actor_user_id, action, category, target_type, target_id, correlation_id, detail) VALUES ($1,$2,$3,'energy',$4,$5,'energy-history',$6::jsonb)`, [o.tenantId ?? null, by, o.action, o.type, o.target, JSON.stringify(o.detail)]);

/**
 * Takes impossible values out of the figures: the channel has no value any more and is marked "suspect", as a connector does it since 0099. Other channels of the interval stay.
 * The whole row as it was is written to the audit log in the same transaction, one entry for each interval, so that nothing is lost and it can be put back.
 */
export async function markSuspect(q, o) {
  const when = (v, name) => { if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2})$/.test(v ?? '') || Number.isNaN(Date.parse(v))) throw new Refused(`--${name} is a time with its offset, for example 2026-03-01T04:00:00Z`, 2); return v; };
  if (!/^esite_[a-z0-9_]+$/.test(o.site ?? '')) throw new Refused('--site names one facility (esite_…)', 2);
  const from = when(o.from, 'from'), to = when(o.to, 'to'), reason = String(o.reason ?? '').trim();
  if (reason.length < 10) throw new Refused('--reason says what was found, in at least ten characters', 2);
  return inTransaction(q, 'BEGIN', async () => {
    await mustSeeAll(q); await people(q, o.by, o.approvedBy);
    const rows = (await q(`SELECT i.tenant_id, to_char(i.interval_start AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS at, to_jsonb(i) AS original, ${CHANNELS.map(([k, c]) => `${bad(c)} AS bad_${k}`).join(', ')}
      FROM energy_intervals i WHERE i.energy_site_id=$1 AND i.interval_start >= $2::timestamptz AND i.interval_start < $3::timestamptz AND ${ANY} ORDER BY i.interval_start FOR UPDATE`, [o.site, from, to])).rows;
    if (!o.confirm) return { found: rows.length, changed: 0 };
    if (Number(o.expect) !== rows.length) throw new Refused(`${rows.length} interval(s) are there, and --expect says ${o.expect ?? 'nothing'}. Look at them again; nothing was changed.`);
    for (const r of rows) {
      const channels = CHANNELS.filter(([k]) => r[`bad_${k}`]), was = r.original, marks = { ...(was.channel_provenance ?? {}) };
      for (const [k] of channels) marks[k] = { source: marks[k]?.source ?? was.source, quality: 'suspect', provider: marks[k]?.provider ?? was.provider };
      await log(q, o.by, { tenantId: r.tenant_id, action: 'energy.reading.marked_suspect', type: 'energy_site', target: o.site, detail: { intervalStart: r.at, channels: channels.map(([k]) => k), reason, approvedBy: o.approvedBy, original: was } });
      await q(`UPDATE energy_intervals SET ${channels.map(([, c]) => `${c}=NULL`).join(', ')}, channel_provenance=$3::jsonb WHERE energy_site_id=$1 AND interval_start=$2::timestamptz`, [o.site, r.at, JSON.stringify(marks)]);
    }
    return { found: rows.length, changed: rows.length };
  });
}

/** The rule becomes one that the database has checked for every row. It changes no reading, and reading and writing go on meanwhile. */
export async function validate(q, o) {
  if (o.confirm !== 'VALIDATE') throw new Refused('say --confirm VALIDATE when the preflight is clean and both people agree', 2);
  return inTransaction(q, 'BEGIN', async () => {
    await mustSeeAll(q);
    const rule = await ruleState(q);
    if (rule === 'absent') throw new Refused('the rule is not there: apply the migrations first (0099)');
    if (rule === 'validated') return { already: true };
    await people(q, o.by, o.approvedBy);
    const left = await found(q);
    if (left.intervals) throw new Refused(`the preflight is not clean: ${left.intervals} interval(s) need a review. The rule was not validated.`);
    await q(`ALTER TABLE energy_intervals VALIDATE CONSTRAINT ${RULE}`);
    await log(q, o.by, { action: 'energy.rule.validated', type: 'constraint', target: RULE, detail: { approvedBy: o.approvedBy } });
    return { already: false };
  });
}

/** What a failure of the database may say: its code. Its message can name the server, the login or the database. */
export const failure = (e) => (e instanceof Refused ? e.message : `the database could not be asked or refused (${/^[A-Z0-9_]{3,40}$/.test(String(e?.code ?? '')) ? e.code : 'no code'}). Nothing was changed.`);

export async function main(argv, env = process.env, say = console.log) {
  const [command, ...rest] = argv, o = {}, NAMES = { preflight: ['database-url-file'], 'mark-suspect': ['database-url-file', 'site', 'from', 'to', 'by', 'approved-by', 'reason', 'expect', 'confirm'], validate: ['database-url-file', 'by', 'approved-by', 'confirm'] };
  if (!NAMES[command]) { say('usage: energy-history.mjs preflight | mark-suspect | validate (docs/53 §1a)'); return 2; }
  for (let i = 0; i < rest.length; i++) {
    const name = rest[i].replace(/^--/, '');
    if (!rest[i].startsWith('--') || !NAMES[command].includes(name)) { say('an argument is not known. The database is read from DATABASE_URL or --database-url-file, never from the command line.'); return 2; }
    const flag = command === 'mark-suspect' && name === 'confirm';
    o[name.replace(/-(.)/g, (_m, c) => c.toUpperCase())] = flag ? true : rest[++i];
  }
  let client;
  try {
    const url = o.databaseUrlFile ? readFileSync(o.databaseUrlFile, 'utf8').trim() : env.DATABASE_URL;
    if (!url) throw new Refused('DATABASE_URL is not set', 2);
    const { default: pg } = await import('pg');
    client = new pg.Client({ connectionString: url, application_name: 'tropos-energy-history', connectionTimeoutMillis: 15_000 }); client.on('error', () => {});
    await client.connect();
    const q = (text, params) => client.query(text, params);
    if (command === 'preflight') { const r = await preflight(q); say(preflightText(r)); return r.intervals ? 1 : 0; }
    if (command === 'mark-suspect') {
      const r = await markSuspect(q, o);
      say(r.changed ? `${r.changed} interval(s) marked as suspect. What stood there is in the audit log (energy.reading.marked_suspect).` : `${r.found} interval(s) would be marked. Nothing was changed. To do it: --expect ${r.found} --confirm`);
      return 0;
    }
    say((await validate(q, o)).already ? 'the rule was validated before; nothing was done.' : 'the rule is validated: the database has checked every reading, and no reading was changed.');
    return 0;
  } catch (e) { say(failure(e)); return e instanceof Refused ? e.code : 2; } finally { await client?.end().catch(() => {}); }
}

if (startedDirectly(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
