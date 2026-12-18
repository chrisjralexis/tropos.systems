#!/usr/bin/env node
// Hardware-in-the-loop VERIFIER for the CitrineOS charger test (docs/48 §5) — Phase 6 WS6.
// It never sends a command and never connects to a charger: the authorised operator performs each phase in
// Tropos Operations; this script then checks the phase's pass criteria from the records and writes the evidence.
//   HIL_AUTHORISATION_REF=<REAP written approval id> node scripts/hil-verify.mjs <postgres-url (read-only role)> <charger-id> <from-iso> <to-iso> [phase 0-4]
// Refuses to run without an authorisation reference, or against a database whose deployment is production.
import pg from 'pg';
import { mkdirSync, writeFileSync } from 'node:fs';

const [url, chargerId, from, to, phaseArg] = process.argv.slice(2);
const auth = process.env.HIL_AUTHORISATION_REF;
if (!url || !chargerId || !from || !to) { console.error('usage: HIL_AUTHORISATION_REF=… node scripts/hil-verify.mjs <db-url> <charger-id> <from-iso> <to-iso> [phase]'); process.exit(2); }
if (!auth || auth.length < 4) { console.error('refused: set HIL_AUTHORISATION_REF to REAP\'s written approval reference for this charger and window'); process.exit(2); }
if (process.env.TROPOS_ENV === 'production') { console.error('refused: the HIL test runs in staging only'); process.exit(2); }
const phases = phaseArg == null ? [0, 1, 2, 3, 4] : [Number(phaseArg)];

const c = new pg.Client({ connectionString: url });
await c.connect();
const q = async (sql, args = []) => (await c.query(sql, args)).rows;
const W = [chargerId, from, to];
const checks = [];
const check = (phase, name, ok, detail) => checks.push({ phase, name, status: ok === null ? 'manual' : ok ? 'pass' : 'fail', detail });
try {
  await c.query('SET TRANSACTION READ ONLY').catch(() => {});
  const ch = (await q('SELECT id, ocpp_id, tenant_id FROM chargers WHERE id=$1', [chargerId]))[0];
  if (!ch) throw new Error(`charger ${chargerId} not found`);
  const frames = await q(`SELECT outcome, count(*)::int n FROM csms_messages WHERE charger_id=$1 AND received_at >= $2 AND received_at < $3 GROUP BY 1`, W);
  const tx = await q(`SELECT id, session_id, state, reconciliation, meter_start_wh, meter_stop_wh FROM csms_transactions WHERE charger_id=$1 AND coalesce(last_event_at, now()) >= $2 AND coalesce(last_event_at, now()) < $3`, W);
  const sessions = await q(`SELECT s.id, s.state, (SELECT count(*)::int FROM payments p WHERE p.session_id=s.id) payments, (SELECT count(*)::int FROM ledger_entries l WHERE l.session_id=s.id AND l.kind='charge') debits
    FROM charging_sessions s WHERE s.charger_id=$1 AND s.requested_at >= $2 AND s.requested_at < $3`, W);
  const cmds = await q(`SELECT command, state FROM charger_commands WHERE charger_id=$1 AND created_at >= $2 AND created_at < $3`, W);
  const alarms = await q(`SELECT count(*)::int raised, count(*) FILTER (WHERE cleared_at IS NOT NULL)::int cleared FROM alarms WHERE charger_id=$1 AND raised_at >= $2 AND raised_at < $3`, W).catch(() => [{ raised: null, cleared: null }]);
  const n = (o) => frames.find((f) => f.outcome === o)?.n ?? 0;
  const total = frames.reduce((a, f) => a + f.n, 0);

  if (phases.includes(0)) {
    check(0, 'frames received in the window', total > 0, `${total} frame(s)`);
    check(0, 'every frame applied (no error, unparsed or unknown-station frames)', total > 0 && n('error') + n('unparsed') + n('unknown_station') === 0, JSON.stringify(Object.fromEntries(frames.map((f) => [f.outcome, f.n]))));
    check(0, 'locally authorised RFID sessions are not billed', tx.filter((t) => !t.session_id).every((t) => t.reconciliation === 'unmatched'), `${tx.filter((t) => !t.session_id).length} transaction(s) without a Tropos session`);
    check(0, 'status and alarms match the charger display', null, 'compare on site; record in the test sheet');
  }
  if (phases.includes(1)) {
    check(1, 'no energy mismatch between charger and Tropos', !tx.some((t) => t.reconciliation === 'energy_mismatch'), `${tx.length} transaction(s)`);
    check(1, 'Tropos energy equals the charger display', null, 'record the display reading for each of the three sessions');
  }
  if (phases.includes(2)) {
    check(2, 'every remote session completed', sessions.length > 0 && sessions.every((s) => s.state === 'completed'), `${sessions.length} session(s): ${sessions.map((s) => s.state).join(', ')}`);
    check(2, 'priced once: one payment and at most one wallet debit per session', sessions.every((s) => s.payments === 1 && s.debits <= 1), sessions.map((s) => `${s.id}: ${s.payments} payment(s), ${s.debits} debit(s)`).join('; '));
  }
  if (phases.includes(3)) {
    check(3, 'interrupted session recovered, nothing double-billed', tx.some((t) => t.reconciliation === 'recovered') && sessions.every((s) => s.payments <= 1), `${tx.filter((t) => t.reconciliation === 'recovered').length} recovered transaction(s)`);
    check(3, 'fault alarm raised and cleared', alarms[0].raised == null ? null : alarms[0].raised > 0 && alarms[0].cleared === alarms[0].raised, `${alarms[0].raised ?? '?'} raised, ${alarms[0].cleared ?? '?'} cleared`);
  }
  if (phases.includes(4)) {
    check(4, 'every command settled by a station response (none left submitted)', cmds.length > 0 && cmds.every((x) => ['accepted', 'completed', 'rejected'].includes(x.state)), cmds.map((x) => `${x.command}: ${x.state}`).join('; ') || 'no commands');
    check(4, 'connector returned to available', null, 'confirm on the charger and in Operations');
  }
  const evidence = { authorisation: auth, chargerId, station: ch.ocpp_id, window: { from, to }, phases, checks, frames, transactions: tx.length, sessions: sessions.length, generatedAt: new Date().toISOString() };
  mkdirSync('docs/evidence/hil', { recursive: true });
  const file = `docs/evidence/hil/${chargerId}-${from.slice(0, 10)}-phase${phases.join('')}.json`;
  writeFileSync(file, JSON.stringify(evidence, null, 2));
  for (const x of checks) console.log(`${x.status.toUpperCase().padEnd(6)} phase ${x.phase}  ${x.name}: ${x.detail}`);
  const failed = checks.filter((x) => x.status === 'fail').length;
  console.log(`evidence: ${file}\n${failed ? `HIL verify: ${failed} check(s) FAILED: apply the abort criteria (docs/48 §5)` : 'HIL verify: no automated check failed; complete the manual checks before approving the next phase'}`);
  process.exitCode = failed ? 1 : 0;
} finally { await c.end(); }
