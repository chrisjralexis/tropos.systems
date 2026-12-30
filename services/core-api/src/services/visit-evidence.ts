// Tropos Field as a source of evidence (services/evidence.ts): what the record of a visit shows, for those who may read it.
//
// Counts and states only. What a technician wrote, photographed or measured stays in the record, which has its own page and its own rules; it is not
// repeated here, not given to a model, and cannot carry an instruction or a name into an explanation. The company that came is not named either.
import { localDate, type EvidenceRef } from '@tropos/shared';
import { siteAllowed } from '../auth/principal';
import type { Deps } from '../modules/common';
import type { Draft, Item, Source } from './evidence';
import { fieldAccess } from './field-access';
import { day } from './report-words';

type Row = Record<string, unknown>;
const s = (v: unknown) => v as string, many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const DONE = ['submitted', 'verified', 'closed'];
/** What is known of a visit before somebody has sent the record. */
const OPEN: Record<string, string> = { planned: 'A visit is planned; nobody is assigned to it yet.', assigned: 'A visit is assigned and has not begun.', accepted: 'A visit was accepted and has not begun.', in_progress: 'A visit is under way; its record is not complete.',
  paused: 'A visit was interrupted; its record is not complete.', changes_requested: 'The record of a visit was sent back to be completed.', cancelled: 'A visit was cancelled.' };

export function visitSource(deps: Deps): Source<{ v: Row; owner: boolean }> {
  const field = fieldAccess(deps);
  return { product: 'field', kind: 'visit', capability: 'energy_services',
    async authorise(p, id) {
      const v = await field.loadVisit(id);
      if (!v || !field.canSee(p, v)) return null;
      const owner = siteAllowed(p, 'workorders.read', s(v.tenant_id), s(v.energy_site_id));
      // As for the record itself: a service company whose delegation has ended, and a person whose assignment has, do not read it any more.
      return owner || (field.live(v) && (field.isWorker(p, v) || field.actsWith(p, v, 'field.review') || field.actsWith(p, v, 'field.dispatch'))) ? { v, owner } : null;
    },
    async read(p, id, { v, owner }) {
      const ref = `field.visit:${id}`, zone = s(v.site_timezone) ?? 'UTC', on = (t: unknown) => day(localDate(new Date(t as string), zone)), state = s(v.state), done = DONE.includes(state);
      const r = await deps.db.tx(await field.requestCtx(p), async (q) => ({
        kinds: (await q.query<{ kind: string; severe: boolean; n: number }>(`SELECT kind, coalesce(severity IN ('high','critical'), false) AS severe, count(*)::int n FROM field_observations WHERE visit_id=$1 GROUP BY 1, 2`, [id])).rows,
        measured: (await q.query<{ n: number }>('SELECT count(*)::int n FROM field_measurements m WHERE visit_id=$1 AND NOT EXISTS (SELECT 1 FROM field_measurements x WHERE x.supersedes_id=m.id)', [id])).rows[0]!.n }));
      const count = (f: (k: { kind: string; severe: boolean }) => boolean) => r.kinds.filter(f).reduce((a, k) => a + k.n, 0);
      /** Each kind with its worst: a critical safety observation is not "1 other observation". */
      const of = (kind: string, one: string) => { const n = count((k) => k.kind === kind), bad = count((k) => k.kind === kind && k.severe); return n ? `${many(n, one)}${bad ? ` (${bad} of high or critical severity)` : ''}` : ''; };
      const others = count((k) => k.kind !== 'defect' && k.kind !== 'safety'), othersBad = count((k) => k.kind !== 'defect' && k.kind !== 'safety' && k.severe);
      const who = v.provider_tenant_id == null ? 'the organisation’s own staff' : 'a service company', content = [of('safety', 'safety observation'), of('defect', 'defect'), others ? `${many(others, 'other observation')}${othersBad ? ` (${othersBad} of high or critical severity)` : ''}` : '', many(r.measured, 'measurement')].filter(Boolean).join(', ');
      const noDefect = count((k) => k.kind === 'defect') ? '' : ' No defect was entered; that is not a finding that there is none.';
      const checked = state === 'submitted' ? 'Nobody has checked the record yet.' : `A supervisor checked the record on ${on(v.verified_at)}; that is no professional approval.`;
      const text = done ? `The record of a visit by ${who}, sent on ${on(v.submitted_at)}, holds ${content}.${noDefect} ${checked} A record says what was found and done, not that the output has recovered.` : OPEN[state]!;
      const statement: Draft = { slug: 'visit:record', kind: 'observation', text, evidence: [ref], source: done ? `The record of the visit in Tropos Field, entered by the person on site.` : 'The state of the visit in Tropos Field.', uncertainty: done ? 'What was typed on site. Tropos has not verified it against anything.' : 'Nothing is known about the site from this.' };
      const at = v.submitted_at ?? v.updated_at, about: EvidenceRef = { ref, product: 'field', kind: 'visit', entity: { kind: 'service_visit', id }, period: done ? { from: localDate(new Date(v.submitted_at as string), zone), to: localDate(new Date(v.submitted_at as string), zone), timeZone: zone } : null,
        source: statement.source, freshness: { state: 'current', asOf: deps.now().toISOString(), text: `Last changed on ${on(at)}. What a telephone without a connection still holds is not in it.` }, validity: done ? 'valid' : 'not_proven', coverage: null, methodology: null,
        limitations: ['The record says what somebody noted on site. It does not show the cause of low output, and not that the output has recovered.'], link: owner ? `#/field/visit/${id}` : null };
      return { about, statements: [statement], unknown: done ? [] : ['What was found on site.'], dataClass: 'customer' } satisfies Item;
    } };
}
