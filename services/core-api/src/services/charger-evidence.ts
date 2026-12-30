// Tropos Operations as a source of evidence (services/evidence.ts, docs/120): which chargers of a network need to be looked at, and whether that is an
// outage or only missing data.
//
// The distinction is the whole point. A charger that is in contact and reports a fault says itself that something is wrong. A charger that is silent says
// nothing: it may be charging a car at this moment. Silence is therefore never called an outage, and what a silent charger said last is said to be old.
//
// Nothing about drivers is read here, not even that somebody is charging. A charger is named only beside a statement, for the page; a model receives the
// statement without the name. Nothing is sent to a charger.
import { CHARGER_QUESTIONS, freshness, STALE_AFTER_S, type EvidenceRef } from '@tropos/shared';
import { ctxFor, siteAllowed, tenantsWith } from '../auth/principal';
import type { DbContext } from '../db/db';
import type { Deps } from '../modules/common';
import { iso } from '../modules/common';
import { only, type Draft, type Item, type Source } from './evidence';
import { many, named, span } from './evidence-words';

type Row = Record<string, unknown>;
type Connector = { no: number; status: string };
export interface ChargerFacts { id: string; ocppId: string; siteId: string; siteName: string; adapter: string; lastSeenAt: string | null; connectors: Connector[]; alarms: number }
export type ChargerState = 'fault' | 'silent' | 'never' | 'alarm' | 'closed' | 'fine';
const s = (v: unknown) => v as string;
const THEIRS = 'What the chargers reported about themselves. Nobody has confirmed it on site.', CUT_OFF = 'A charger without a connection can go on charging.';
const LIMIT_MS = STALE_AFTER_S.chargerStatus * 1000;

/** What the last contact and the last report of a charger show, the most telling first. */
export function stateOfCharger(c: Pick<ChargerFacts, 'lastSeenAt' | 'connectors' | 'alarms'>, now: Date): ChargerState {
  if (!c.lastSeenAt) return 'never';
  if (freshness(c.lastSeenAt, STALE_AFTER_S.chargerStatus, now) !== 'live') return 'silent';
  if (c.connectors.some((k) => k.status === 'faulted')) return 'fault';
  // An alarm is closed when its connector is available again. One that went on to charge has an open alarm and no fault: that is no outage.
  if (c.alarms) return 'alarm';
  return c.connectors.some((k) => k.status === 'offline') ? 'closed' : 'fine';
}
const of = (c: ChargerFacts, status: string) => { const own = c.connectors.filter((k) => k.status === status).map((k) => k.no); return own.length ? `connector${own.length > 1 ? 's' : ''} ${own.join(', ')}` : ''; };

export function networkSource(deps: Deps): Source<DbContext> {
  return { product: 'operations', kind: 'chargers', capability: 'charging',
    asks: { feature: 'operations.chargers', budget: (_p, id) => id, questions: {
      [CHARGER_QUESTIONS[0]]: { offer: only(/^(value:summary|fault:|silent:|never:|alarm:|closed:)/, /^$/) },
      [CHARGER_QUESTIONS[1]]: { offer: only(/^value:(summary|means)/, /^place:/) },
      [CHARGER_QUESTIONS[2]]: { offer: only(['value:summary'], /^check:/), needs: 'check' } } },
    async authorise(p, id) {
      const t = tenantsWith(p, 'chargers.read');
      return t !== '*' && t.includes(id) ? { ...ctxFor(p, 'chargers.read'), tenantIds: [id] } : null;
    },
    async read(p, id, ctx) {
      const now = deps.now(), t = now.getTime();
      const rows = (await deps.db.tx(ctx, (q) => q.query<Row>(`SELECT c.id, c.ocpp_id, c.adapter, c.site_id, s.name AS site_name, c.last_seen_at,
          (SELECT json_agg(json_build_object('no', k.connector_no, 'status', k.status) ORDER BY k.connector_no) FROM connectors k WHERE k.charger_id=c.id) AS connectors,
          (SELECT count(*)::int FROM alarms a WHERE a.charger_id=c.id AND a.cleared_at IS NULL AND a.severity IN ('major','critical')) AS alarms
        FROM chargers c JOIN sites s ON s.id=c.site_id WHERE c.tenant_id=$1 AND c.lifecycle='live' AND s.lifecycle='live' ORDER BY c.id`, [id]))).rows;
      // A person may have some sites of the organisation only: neither the others nor how many there are is said.
      const mine = rows.filter((r) => siteAllowed(p, 'chargers.read', id, s(r.site_id))), part = p.memberships.some((m) => m.tenantId === id && m.siteIds != null) && !p.memberships.some((m) => m.tenantId === id && m.siteIds == null);
      const all: ChargerFacts[] = mine.map((r) => ({ id: s(r.id), ocppId: s(r.ocpp_id), siteId: s(r.site_id), siteName: s(r.site_name), adapter: s(r.adapter), lastSeenAt: iso(r.last_seen_at), connectors: (r.connectors as Connector[] | null) ?? [], alarms: Number(r.alarms) }));
      const ref = `operations.chargers:${id}`, evidence = [ref], by = (x: ChargerState) => all.filter((c) => stateOfCharger(c, now) === x), fault = by('fault'), silent = by('silent'), never = by('never'), alarm = by('alarm'), closed = by('closed'), fine = by('fine');
      const statements: Draft[] = [], subject = (c: ChargerFacts) => ({ id: c.id, label: `${c.ocppId} · ${c.siteName}` }), source = 'What the chargers last reported, and when Tropos last heard from them.', limit = span(LIMIT_MS), mineIs = part ? 'at the sites you can see' : 'of this network', are = (xs: unknown[], one: string, more: string) => (xs.length ? `${xs.length} ${xs.length === 1 ? one : more}` : `none ${one}`);
      statements.push({ slug: 'value:summary', kind: 'observation', evidence, source, uncertainty: THEIRS,
        text: !all.length ? `No charger ${mineIs} is in operation in Tropos, so there is nothing to investigate.`
          // A fault and silence are always said, also that there is none; of the other groups those that are not empty. The numbers add up to all chargers.
          : `${many(all.length, 'charger')} ${mineIs} ${all.length === 1 ? 'is' : 'are'} in operation: ${named([are(fault, 'is in contact and reports a fault', 'are in contact and report a fault'), are(silent, `has been silent for more than ${limit}`, `have been silent for more than ${limit}`), ...(never.length ? [are(never, 'has never been in contact', 'have never been in contact')] : []), ...(alarm.length ? [are(alarm, 'is in contact with an alarm still open', 'are in contact with an alarm still open')] : []),
            ...(closed.length ? [are(closed, 'is in contact and reports a connector out of service', 'are in contact and report a connector out of service')] : []), ...(fine.length ? [are(fine, 'is in contact without anything to investigate', 'are in contact without anything to investigate')] : [])], 9)}.` });
      for (const c of fault) statements.push({ slug: `fault:${c.id}`, kind: 'observation', subject: subject(c), evidence, source, uncertainty: THEIRS,
        text: `This charger is in contact and reports a fault on ${of(c, 'faulted')}. That is evidence of an outage: the charger says so itself.${of(c, 'available') || of(c, 'inuse') ? ' At least one other connector does not report a fault.' : ''}` });
      const elsewhere = (c: ChargerFacts) => all.filter((x) => x.siteId === c.siteId && x.id !== c.id);
      for (const c of silent) statements.push({ slug: `silent:${c.id}`, kind: 'observation', subject: subject(c), evidence, source, uncertainty: CUT_OFF,
        text: `This charger has not been in contact for ${span(t - new Date(c.lastSeenAt!).getTime())}. That is missing data and not evidence of an outage: whether it charges is not known.${of(c, 'faulted') ? ` The last thing it reported was a fault on ${of(c, 'faulted')}.` : c.alarms ? ' An alarm of it was still open then.' : ''}` });
      for (const c of never) statements.push({ slug: `never:${c.id}`, kind: 'observation', subject: subject(c), evidence, source, uncertainty: CUT_OFF, text: 'This charger is entered as in operation, and Tropos has never heard from it. Whether it charges is not known.' });
      for (const c of alarm) statements.push({ slug: `alarm:${c.id}`, kind: 'observation', subject: subject(c), evidence, source, uncertainty: THEIRS, text: `This charger is in contact, and no connector reports a fault now, but ${many(c.alarms, 'alarm')} of high severity ${c.alarms === 1 ? 'is' : 'are'} still open for it. That alone is no evidence of an outage.` });
      for (const c of closed) statements.push({ slug: `closed:${c.id}`, kind: 'observation', subject: subject(c), evidence, source, uncertainty: THEIRS, text: `This charger is in contact and reports that ${of(c, 'offline')} ${c.connectors.filter((k) => k.status === 'offline').length > 1 ? 'are' : 'is'} out of service. It reports no fault: somebody may have taken it out of service on purpose.` });

      if (fault.length) statements.push({ slug: 'value:means:fault', kind: 'observation', evidence, source, uncertainty: THEIRS, text: `An outage is what ${many(fault.length, 'charger reports', 'chargers report')}: in contact within the last ${limit}, and with a fault of ${fault.length === 1 ? 'its' : 'their'} own.` });
      if (silent.length + never.length) statements.push({ slug: 'value:means:silent', kind: 'observation', evidence, source, uncertainty: CUT_OFF, text: `Only the data is missing of ${many(silent.length + never.length, 'charger')}: nothing arrived within the last ${limit}, and nothing says that ${silent.length + never.length === 1 ? 'it is' : 'they are'} out of order.` });
      if (!fault.length && !silent.length && !never.length && all.length) statements.push({ slug: 'value:means:none', kind: 'observation', evidence, source, uncertainty: THEIRS, text: 'Neither: every charger is in contact, and none reports a fault.' });
      // Whether the others at the same place are silent too tells a shared connection from a single charger. It is an indication and no proof.
      const seenAt = new Set<string>();
      for (const c of silent) {
        const others = elsewhere(c); if (!others.length || seenAt.has(c.siteId)) continue; seenAt.add(c.siteId);
        const quiet = [c, ...others].filter((x) => silent.includes(x)), speaking = others.filter((x) => !silent.includes(x) && !never.includes(x)), at = { id: c.siteId, label: c.siteName };
        statements.push(speaking.length ? { slug: `place:${c.siteId}`, kind: 'hypothesis', subject: at, evidence, source, uncertainty: 'An indication. Nobody has confirmed it.', text: `At this place ${many(speaking.length, 'other charger is', 'other chargers are')} in contact, so the connection of ${quiet.length === 1 ? 'the silent charger' : 'the silent chargers'} could be the reason rather than one that the whole place shares.` }
          : quiet.length > 1 ? { slug: `place:${c.siteId}`, kind: 'hypothesis', subject: at, evidence, source, uncertainty: 'An indication. Nobody has confirmed it.', text: `All ${quiet.length} chargers at this place that were ever in contact are silent, so the supply or the connection that they share could be the reason rather than ${quiet.length} separate faults.` } : { slug: `place:${c.siteId}`, kind: 'hypothesis', subject: at, evidence, source, uncertainty: 'An indication. Nobody has confirmed it.', text: 'No other charger at this place has been in contact, so nothing there tells a fault of the charger from an interrupted connection.' });
      }
      if (fault.length) statements.push({ slug: 'check:fault', kind: 'check', evidence, source: 'What tells the possible causes apart.', uncertainty: 'A suggestion. Nothing was ordered, and nothing was sent to a charger.', text: 'For a charger that reports a fault: read its alarm in Operations, and let somebody look at the display and at the connector that it names.' });
      if (silent.length || never.length) statements.push({ slug: 'check:silent', kind: 'check', evidence, source: 'What tells the possible causes apart.', uncertainty: 'A suggestion. Nothing was ordered, and nothing was sent to a charger.', text: 'For a silent charger: ask somebody at the place whether it has power and shows an error, before anybody is sent for a repair. If it works, look at its connection.' });
      if (alarm.length) statements.push({ slug: 'check:alarm', kind: 'check', evidence, source: 'What tells the possible causes apart.', uncertainty: 'A suggestion. Nothing was ordered, and nothing was sent to a charger.', text: 'For an alarm that is still open: read it in Operations. It ends when the connector is available again, or when a work order for it has been completed.' });
      if (closed.length) statements.push({ slug: 'check:closed', kind: 'check', evidence, source: 'What tells the possible causes apart.', uncertainty: 'A suggestion. Nothing was ordered, and nothing was sent to a charger.', text: 'For a connector out of service: ask whether somebody took it out of service on purpose.' });

      const quiet = silent.length + never.length, about: EvidenceRef = { ref, product: 'operations', kind: 'chargers', entity: { kind: 'charging_network', id }, period: null, source,
        freshness: { state: all.length && quiet === all.length ? 'behind' : 'current', asOf: now.toISOString(), text: `Read now. A charger counts as in contact when Tropos heard from it within the last ${limit}.` }, validity: all.length && quiet === all.length ? 'not_proven' : 'valid', coverage: all.length ? (all.length - quiet) / all.length : null,
        methodology: null, limitations: ['It rests on what the chargers report about themselves. It is no inspection.', ...(part ? ['Only the sites that you can see are counted.'] : []), ...(all.some((c) => c.adapter.startsWith('sim.')) ? ['Chargers of this network are simulated.'] : [])], link: '#/' };
      const unknown = [...(quiet ? ['Whether the silent chargers charge.'] : []), ...(fault.length ? ['What is wrong with a charger that reports a fault, and whether a person has already seen it.'] : []), 'Whether a charger in contact without a fault really delivers energy: only a session shows that.'];
      return { about, statements, unknown: all.length ? unknown : [], dataClass: all.length && all.every((c) => c.adapter.startsWith('sim.')) ? 'synthetic' : 'customer' } satisfies Item;
    } };
}
