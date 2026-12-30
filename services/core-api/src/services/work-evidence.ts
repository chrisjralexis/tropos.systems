// Tropos Core as a source of evidence (services/evidence.ts, docs/120): which background work or connections need attention, and when each last succeeded.
//
// For platform administrators only. It says how many and since when, by kind of work and by manufacturer: never for which organisation, never the text of an
// error, never the name of a secret, a facility or a person. Those have their pages, with their own rules. It repeats and restarts nothing.
//
// "Late" is no limit that somebody chose: when more than two intervals have passed since the last success, at least one run is missing. For work that runs
// every minute the limit is three minutes, as for the health check (services/monitor.ts).
import { WORK_QUESTIONS, type EvidenceRef } from '@tropos/shared';
import { connector } from '../integrations/energy/connectors';
import type { Deps } from '../modules/common';
import { NO_CREDENTIAL } from './energy-connectors';
import { RECURRING } from './engine';
import { only, type Draft, type Item, type Source } from './evidence';
import { ago, many, moment, named } from './evidence-words';

type Row = Record<string, unknown>;
const s = (v: unknown) => v as string, ms = (t: unknown) => (t == null ? null : new Date(t as string).getTime()), MIN = 60_000;
/** Every kind of job by a name that a person understands (services/handlers.ts). */
export const WORK: Record<string, string> = {
  'monitor.check': 'The health check of the platform', 'edge.monitor': 'Watching the Edge gateways', 'retention.sweep': 'Deleting what is no longer kept', 'storage.look': 'Comparing stored files with their records', 'maintenance.generate': 'Creating the maintenance that falls due',
  'energy.poll': 'Reading the connected solar portals', 'audit.seal': 'Sealing the audit log', 'commands.timeout': 'Closing charger commands without an answer', 'csms.stale': 'Finding charging sessions that fell silent', 'payments.reconcile': 'Reconciling payments', 'ai.sweep': 'Settling abandoned requests to the assistant',
  'saas.usage': 'Measuring the use of subscriptions', 'reports.scheduled': 'Creating scheduled reports', 'documents.scan': 'Scanning uploaded documents', 'notify.push': 'Sending notifications to telephones', 'message.send': 'Sending messages',
};
const TROUBLE: Record<string, string> = { auth_failed: 'the portal refused the sign-in or the number of the plant', no_credential: 'no credential is configured for it here', off: 'reading from portals is switched off here', failing: 'reading fails', stale: 'nothing was read for longer than three intervals', rate_limited: 'the portal limits the number of requests', pending: 'nothing has been read yet' };
const lateAfter = (every: number) => Math.max(3, 2 * every) * MIN, often = (every: number) => (every === 1 ? 'every minute' : every < 60 ? `every ${every} minutes` : every === 60 ? 'every hour' : 'every day');

export function workSource(deps: Deps): Source<true> {
  return { product: 'core', kind: 'work', capability: 'platform_admin',
    asks: { feature: 'core.work', budget: () => null, questions: {
      [WORK_QUESTIONS[0]]: { offer: only(/^(value:summary|work:|link:)/, /^check:/) },
      [WORK_QUESTIONS[1]]: { offer: only(/^(work:|fine:|link:|good:)/, /^$/) } } },
    async authorise(p, id) { return id === 'platform' && p.memberships.some((m) => m.role === 'platform_admin') ? true : null; },
    async read() {
      const now = deps.now(), t = now.getTime(), zone = 'UTC', on = (x: unknown) => `${moment(x, zone)} UTC`;
      const r = await deps.db.sys(async (q) => ({
        jobs: (await q.query<Row>(`SELECT kind, max(updated_at) FILTER (WHERE state='done') AS done, count(*) FILTER (WHERE state='dead')::int AS dead, max(updated_at) FILTER (WHERE state='dead') AS died, count(*) FILTER (WHERE state='queued' AND attempts > 0)::int AS again FROM jobs GROUP BY kind`)).rows,
        kept: (await q.query<{ d: number }>(`SELECT retain_days AS d FROM retention_policies WHERE data_class='jobs'`)).rows[0]?.d ?? null,
        links: (await q.query<Row>(`SELECT adapter, x.state AS poll_state, count(*)::int AS n, max(last_success_at) AS newest, min(last_success_at) AS oldest, count(*) FILTER (WHERE last_success_at IS NULL)::int AS never FROM integration_connections c,
          LATERAL (SELECT CASE WHEN c.poll_state='auth_failed' AND c.last_error=$2 THEN 'no_credential' WHEN $3 AND c.poll_state<>'auth_failed' THEN 'off' WHEN c.poll_state='ok' AND c.last_success_at < $1::timestamptz - make_interval(secs => c.poll_interval_s * 3) THEN 'stale' ELSE c.poll_state END AS state) x
          WHERE mode='live_readonly' AND (enabled OR c.poll_state='auth_failed') GROUP BY adapter, x.state ORDER BY adapter, x.state`, [now.toISOString(), NO_CREDENTIAL, deps.cfg.ENERGY_CONNECTORS !== 'on'])).rows,
        gateways: (await q.query<{ active: number; affected: number }>(`SELECT count(*)::int AS active, count(*) FILTER (WHERE EXISTS (SELECT 1 FROM edge_gateway_signals x WHERE x.gateway_id=g.id AND x.resolved_at IS NULL))::int AS affected FROM edge_gateways g WHERE g.status='active'`)).rows[0]!,
      }));
      const ref = 'core.work:platform', evidence = [ref], statements: Draft[] = [], say = (slug: string, kind: Draft['kind'], text: string, source: string, uncertainty: string) => statements.push({ slug, kind, text, evidence, source, uncertainty });
      const JOBS = 'The list of background jobs of Tropos Core.', DID = 'A job that succeeded ended without an error. That says nothing about what an outside service did with it.', LINKS = 'The state of the connections, as the last attempt left it.';
      const byKind = new Map(r.jobs.map((j) => [s(j.kind), j])), recurring = Object.keys(RECURRING).filter((k) => RECURRING[k]!.on(deps.cfg)), kinds = [...new Set([...recurring, ...byKind.keys()])];
      let trouble = 0, fine = 0, behind = false;
      for (const k of kinds) {
        const j = byKind.get(k), done = ms(j?.done), died = ms(j?.died), dead = Number(j?.dead ?? 0), again = Number(j?.again ?? 0), every = recurring.includes(k) ? RECURRING[k]!.every : null, name = WORK[k] ?? `Work of the kind ${k}`, late = every != null && (done == null || t - done > lateAfter(every));
        const last = done == null ? `${name}: no success is recorded.` : `${name} last succeeded on ${on(done)}, ${ago(Math.max(0, t - done))}.`;
        if (!late && !dead && !again) { fine++; say(`fine:${k}`, 'observation', last, JOBS, DID); continue; }
        trouble++; behind ||= late;
        say(`work:${k}`, 'observation', `${last}${every == null ? '' : late ? ` It should run ${often(every)}${done == null ? '.' : ', so at least one run is missing.'}` : ` It runs ${often(every)}.`}${dead ? ` ${many(dead, 'job')} of this kind ${dead === 1 ? 'was' : 'were'} given up after the last attempt, ${dead === 1 ? '' : 'the latest '}on ${on(died)}${done != null && died != null && done > died ? '; others have succeeded since' : ''}.` : ''}${again ? ` ${many(again, 'job')} failed and ${again === 1 ? 'is' : 'are'} waiting for another attempt.` : ''}${k === 'monitor.check' && late ? ' This check runs in the background worker, so everything that the worker does may be standing still.' : ''}`, JOBS, DID);
      }
      const adapters = [...new Set(r.links.map((l) => s(l.adapter)))];
      for (const a of adapters) {
        const own = r.links.filter((l) => l.adapter === a), n = own.reduce((x, l) => x + Number(l.n), 0), bad = own.filter((l) => l.poll_state !== 'ok'), badN = bad.reduce((x, l) => x + Number(l.n), 0), newest = Math.max(...own.map((l) => ms(l.newest) ?? 0)), vendor = connector(a)?.vendor ?? 'Another portal';
        const last = n === 1 ? (newest ? `Its last success was on ${on(newest)}.` : 'It has never succeeded.') : newest ? `The latest success of any of them was on ${on(newest)}.` : 'None of them has ever succeeded.';
        if (!badN) { fine++; say(`good:${a}`, 'observation', `${vendor}: ${n === 1 ? 'the only connection is' : `all ${n} connections are`} read as planned. ${last}`, LINKS, DID); continue; }
        trouble++;
        const oldest = Math.min(...bad.map((l) => ms(l.oldest) ?? Infinity)), never = bad.reduce((x, l) => x + Number(l.never), 0), why = (l: Row) => TROUBLE[s(l.poll_state)] ?? 'it is not read';
        say(`link:${a}`, 'observation', n === 1 ? `${vendor}: the only connection needs attention: ${why(bad[0]!)}. ${last}`
          : `${vendor}: ${badN} of ${n} connections ${badN === 1 ? 'needs' : 'need'} attention: ${named(bad.map((l) => `${l.n} because ${why(l)}`), 6)}. ${last}${Number.isFinite(oldest) ? ` The one that has waited longest last succeeded on ${on(oldest)}.` : ''}${never && newest ? ` ${never} ${never === 1 ? 'has' : 'have'} never succeeded.` : ''}`, LINKS, DID);
      }
      if (r.gateways.active) {
        const bad = r.gateways.affected, text = bad ? `Edge gateways: ${bad} of ${r.gateways.active} in use ${bad === 1 ? 'has' : 'have'} an open signal about contact or data.` : `Edge gateways: none of the ${r.gateways.active} in use has an open signal.`;
        if (bad) trouble++; else fine++; say(bad ? 'link:gateways' : 'good:gateways', 'observation', text, 'The signals of the gateway monitor.', 'A signal is about communication. It is no finding about a plant.');
      }
      statements.unshift({ slug: 'value:summary', kind: 'observation', evidence, source: `${JOBS} ${LINKS}`, uncertainty: DID, text: `Of ${many(trouble + fine, 'kind')} of background work and connections, ${trouble} ${trouble === 1 ? 'needs' : 'need'} attention and ${fine} ${fine === 1 ? 'does' : 'do'} not.` });
      if (r.jobs.some((j) => Number(j.dead) > 0)) say('check:dead', 'check', 'For a job that was given up: read its error in the platform console, correct the cause, and only then let it run again.', 'What a platform administrator can do.', 'A suggestion. Nothing was restarted.');
      if (behind) say('check:worker', 'check', 'For work that is late: look whether the background worker is running, and at its log.', 'What tells the possible causes apart.', 'A suggestion. Nothing was restarted.');
      if (r.links.some((l) => l.poll_state !== 'ok')) say('check:link', 'check', 'For a connection: open it in the platform console. After a refused sign-in it stays off until somebody has renewed the credential and switched it on.', 'What a platform administrator can do.', 'A suggestion. Nothing was restarted.');
      const about: EvidenceRef = { ref, product: 'core', kind: 'work', entity: { kind: 'platform', id: 'platform' }, period: null, source: `${JOBS} ${LINKS}`, freshness: { state: 'current', asOf: now.toISOString(), text: 'Read now. Times are in UTC.' }, validity: 'valid', coverage: null, methodology: null,
        limitations: ['It names no organisation, no facility and no error text: those are on their own pages.'], link: '#/' };
      return { about, statements, unknown: [...(r.kept == null ? [] : [`Whether something succeeded more than ${r.kept} days ago: the list keeps a success for so long.`]), 'Why a job or a connection failed: the recorded error is in the platform console and is not repeated here.', 'What does not run as a job: the progress of charging sessions and the payments that wait for the provider are in the health check of the platform.'], dataClass: 'customer' } satisfies Item;
    } };
}
