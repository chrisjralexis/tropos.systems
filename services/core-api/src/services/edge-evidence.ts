// Tropos Edge as a source of evidence (services/evidence.ts, docs/120): when a gateway last delivered readings, and where they are missing.
//
// It speaks of communication and of data, never of the plant. A reading that is missing is not zero output and not a fault: an inverter that switches
// itself off at night, a network that was down and a gateway without power look the same from here. Nothing is sent to the gateway; there is no way to.
//
// Three things that are easily taken for one are kept apart: contact (the gateway spoke with Tropos), delivery (Tropos accepted readings), and gaps (a
// time for which no usable reading exists, by the moment of measuring). A gateway without a connection keeps its readings and sends them later, so an
// hour without contact is not an hour without readings.
import { type EvidenceRef } from '@tropos/shared';
import { ctxFor, siteAllowed } from '../auth/principal';
import type { DbContext, Queryable } from '../db/db';
import type { Deps } from '../modules/common';
import { contactLimitMs } from './edge-monitor';
import { only, type Draft, type Item, type Source } from './evidence';
import { ago, many, moment, named, span } from './evidence-words';
import { GATEWAY_QUESTIONS } from '@tropos/shared';

type Row = Record<string, unknown>;
const s = (v: unknown) => v as string, ms = (t: unknown) => (t == null ? null : new Date(t as string).getTime());
const DAY_MS = 86_400_000;
/** How far back the readings are looked through: a week, or less where a gateway reads so often, or so much, that a week would be too many rows for one answer. */
const WINDOW_MS = 7 * DAY_MS, POLLS = 20_000, ROWS = 400_000;
/** Stretches that are named one by one; the others are counted. */
const NAMED = 3;
const KIND: Record<string, string> = { pv_array: 'solar array', inverter: 'inverter', battery: 'battery', meter: 'meter', ev_charger: 'charger', gateway: 'gateway', irradiance_sensor: 'irradiance sensor' };
const LOST: Record<string, string> = { queue_full: 'its storage was full', disk_full: 'its disk was full', corrupt: 'they were damaged in its storage' };

/** `failed`: the gateway ran in this time, and what it recorded was not usable. */
export interface Stretch { from: number; to: number; open: boolean; failed?: boolean }
const overlap = (a: Stretch, b: Stretch) => Math.max(0, Math.min(a.to, b.to) - Math.max(a.from, b.from));

/** Where usable readings are missing, by the moment of measuring. `silent`: none of any equipment; an answer that was an error is no reading. `unread`: for
 *  each piece of equipment, the times in which there were readings of others but none of it. Both only when longer than the time after which a gateway
 *  counts as out of contact. A gap that had begun before the time that is looked through keeps its true beginning. */
export async function gapsOf(q: Queryable, g: { id: string; pollSeconds: number }, equipment: { deviceId: string; since: number; parameters: string[] }[], now: number): Promise<{ from: number; silent: Stretch[]; unread: Map<string, Stretch[]>; lastGood: Map<string, number> }> {
  const limit = contactLimitMs(g.pollSeconds), perPoll = Math.max(1, equipment.reduce((a, e) => a + e.parameters.length, 0)), start = now - Math.min(WINDOW_MS, g.pollSeconds * 1000 * Math.min(POLLS, Math.floor(ROWS / perPoll))), from = Math.max(start, Math.min(...equipment.map((e) => e.since)));
  const rows = (await q.query<{ device_id: string | null; before: unknown; at: unknown }>(`WITH o AS (
      SELECT DISTINCT device_id, observed_at AS at FROM edge_observations
        WHERE quality='good' AND device_id = ANY($1::text[]) AND parameter = ANY($2::text[]) AND gateway_id=$3 AND observed_at >= $4 AND observed_at <= $5),
    every AS (SELECT NULL::text AS device_id, lag(at) OVER (ORDER BY at) AS before, at, lead(at) OVER (ORDER BY at) AS after FROM (SELECT DISTINCT at FROM o) x),
    each AS (SELECT device_id, lag(at) OVER (PARTITION BY device_id ORDER BY at) AS before, at, lead(at) OVER (PARTITION BY device_id ORDER BY at) AS after FROM o)
    SELECT device_id, before, at FROM (SELECT * FROM every UNION ALL SELECT * FROM each) y WHERE before IS NULL OR after IS NULL OR at - before > make_interval(secs => $6) ORDER BY at`,
    [equipment.map((e) => e.deviceId), [...new Set(equipment.flatMap((e) => e.parameters))], g.id, new Date(from).toISOString(), new Date(now).toISOString(), limit / 1000])).rows;
  // The last usable reading before the time that is looked through, so that a gap which was already there is given its beginning, and not that of the week.
  const earlier = new Map((await q.query<{ d: string; at: unknown }>(`SELECT x.d, max(y.at) AS at FROM unnest($2::text[], $3::text[]) AS x(d, p), LATERAL (SELECT max(o.observed_at) AS at FROM edge_observations o WHERE o.device_id=x.d AND o.parameter=x.p AND o.gateway_id=$1 AND o.quality='good' AND o.observed_at < $4) y GROUP BY x.d`,
    [g.id, equipment.flatMap((e) => e.parameters.map(() => e.deviceId)), equipment.flatMap((e) => e.parameters), new Date(from).toISOString()])).rows.map((r) => [r.d, ms(r.at)] as const));
  const before = (device: string | null): number | null => { const all = device ? [earlier.get(device)] : [...earlier.values()], known = all.filter((x) => x != null); return known.length ? Math.max(...known) : null; };
  /** Since when nothing was there: the moment from which readings were expected when that lies in the time that is looked through; otherwise the last reading
   *  before it. */
  const begun = (device: string | null, since: number, expected: number) => (since > start ? since : before(device) ?? Math.min(since, expected));
  /** The rows are the first reading, the last one, and every reading that came late after the one before it. */
  const stretches = (device: string | null, since: number, expected: number): { gaps: Stretch[]; last: number | null } => {
    const own = rows.filter((r) => r.device_id === device).map((r) => ({ before: ms(r.before), at: ms(r.at)! })), gaps: Stretch[] = [];
    if (!own.length) return { gaps: now - since > limit ? [{ from: begun(device, since, expected), to: now, open: true }] : [], last: null };
    if (own[0]!.at - since > limit) gaps.push({ from: begun(device, since, expected), to: own[0]!.at, open: false });
    for (const r of own) if (r.before != null && r.at - r.before > limit) gaps.push({ from: r.before, to: r.at, open: false });
    const last = own.at(-1)!.at; if (now - last > limit) gaps.push({ from: last, to: now, open: true });
    return { gaps, last };
  };
  const silent = stretches(null, from, Math.min(...equipment.map((e) => e.since))).gaps, unread = new Map<string, Stretch[]>(), lastGood = new Map<string, number>();
  for (const e of equipment) {
    const { gaps, last } = stretches(e.deviceId, Math.max(from, e.since), e.since); if (last != null) lastGood.set(e.deviceId, last);
    // What the silence of the whole gateway explains is not said a second time of each piece of equipment.
    const own = gaps.filter((x) => x.to - x.from - silent.reduce((a, y) => a + overlap(x, y), 0) > limit); if (own.length) unread.set(e.deviceId, own);
  }
  // A gateway without power or connection records nothing. Where it recorded errors, it ran.
  if (silent.length) for (const r of (await q.query<{ i: number }>(`SELECT g.i::int AS i FROM unnest($4::timestamptz[], $5::timestamptz[]) WITH ORDINALITY AS g(f, t, i)
      WHERE EXISTS (SELECT 1 FROM edge_observations o WHERE o.device_id = ANY($1::text[]) AND o.parameter = ANY($2::text[]) AND o.gateway_id=$3 AND o.quality<>'good' AND o.observed_at > g.f AND o.observed_at < g.t)`,
    [equipment.map((e) => e.deviceId), [...new Set(equipment.flatMap((e) => e.parameters))], g.id, silent.map((x) => new Date(x.from).toISOString()), silent.map((x) => new Date(x.to).toISOString())])).rows) silent[r.i - 1]!.failed = true;
  return { from, silent, unread, lastGood };
}

export function gatewaySource(deps: Deps): Source<DbContext> {
  return { product: 'edge', kind: 'gateway', capability: 'energy_monitoring',
    asks: { feature: 'edge.gateway', budget: (_p, _id, ctx) => (ctx.tenantIds as string[])[0] ?? null, questions: {
      [GATEWAY_QUESTIONS[0]]: { offer: only(['value:contact', 'value:delivery'], /^value:(waiting|lost)$/) },
      [GATEWAY_QUESTIONS[1]]: { offer: only(/^value:(gaps|equipment|lost|damaged)/, /^value:waiting$/) },
      [GATEWAY_QUESTIONS[2]]: { offer: only(/^value:(gaps|equipment)/, /^(cause|check):/), needs: 'check' } } },
    async authorise(p, id) {
      const g = (await deps.db.tx(ctxFor(p, 'energy.read'), (q) => q.query<Row>('SELECT tenant_id, energy_site_id FROM edge_gateways WHERE id=$1', [id]))).rows[0];
      return g && siteAllowed(p, 'energy.read', s(g.tenant_id), s(g.energy_site_id)) ? { tenantIds: [s(g.tenant_id)], userId: p.userId } : null;
    },
    async read(_p, id, ctx) {
      const now = deps.now(), t = now.getTime();
      const r = await deps.db.tx(ctx, async (q) => {
        const g = (await q.query<Row>('SELECT g.*, e.timezone, e.record_kind FROM edge_gateways g JOIN energy_sites e ON e.id=g.energy_site_id WHERE g.id=$1', [id])).rows[0]; if (!g) return null;
        const mapped = (await q.query<Row>(`SELECT m.device_id, m.created_at, d.kind, pr.definition FROM edge_equipment_mappings m JOIN energy_devices d ON d.id=m.device_id JOIN edge_profiles pr ON pr.key=m.profile_key AND pr.version=m.profile_version
          WHERE m.gateway_id=$1 AND m.removed_at IS NULL ORDER BY m.created_at, m.device_id`, [id])).rows;
        const equipment = mapped.map((m) => ({ deviceId: s(m.device_id), kind: s(m.kind), since: ms(m.created_at)!, parameters: ((m.definition as { parameters: { name: string }[] }).parameters).map((x) => x.name) }));
        const accepted = (await q.query<Row>(`SELECT received_at FROM edge_batches WHERE gateway_id=$1 AND (ack->>'accepted')::int > 0 ORDER BY received_at DESC LIMIT 1`, [id])).rows[0];
        const newest = equipment.length ? (await q.query<Row>(`SELECT max(at) AS at FROM (SELECT (SELECT max(o.observed_at) FROM edge_observations o WHERE o.device_id=x.d AND o.parameter=x.p AND o.gateway_id=$1 AND o.quality='good' AND o.observed_at <= $4) AS at FROM unnest($2::text[], $3::text[]) AS x(d, p)) y`,
          [id, equipment.flatMap((e) => e.parameters.map(() => e.deviceId)), equipment.flatMap((e) => e.parameters), now.toISOString()])).rows[0]?.at : null;
        const gaps = equipment.length ? await gapsOf(q, { id, pollSeconds: Number(g.poll_seconds) }, equipment, t) : null, since = new Date(gaps?.from ?? t - WINDOW_MS).toISOString();
        const lost = (await q.query<Row>('SELECT from_at, to_at, observations, reason FROM edge_data_loss WHERE gateway_id=$1 AND to_at >= $2 ORDER BY from_at', [id, since])).rows;
        const damaged = (await q.query<{ n: number }>(`SELECT count(*)::int n FROM audit_events WHERE target_id=$1 AND tenant_id=$2 AND action='edge.queue.damaged' AND occurred_at >= $3`, [id, g.tenant_id, since])).rows[0]!.n;
        return { g, equipment, accepted: ms(accepted?.received_at), newest: ms(newest), gaps, lost, damaged };
      });
      if (!r) return null;
      const { g, equipment, gaps } = r, ref = `edge.gateway:${id}`, zone = s(g.timezone) ?? 'UTC', on = (x: unknown) => moment(x, zone), limit = contactLimitMs(Number(g.poll_seconds)), seen = ms(g.last_seen_at), ended = ['revoked', 'decommissioned'].includes(s(g.status)), active = s(g.status) === 'active';
      const late = seen == null || t - seen > limit, statements: Draft[] = [], evidence = [ref], from = gaps ? gaps.from : null;
      const say = (slug: string, kind: Draft['kind'], text: string, source: string, uncertainty: string) => statements.push({ slug, kind, text, evidence, source, uncertainty });
      const LOG = 'The contacts and deliveries that Tropos Core recorded.', OWN = 'This is about the gateway and its data, not about the plant.';

      say('value:contact', 'observation', ended ? `This gateway was taken out of use on ${on(g.revoked_at)}, and nothing is expected from it any more. ${seen == null ? 'It was never in contact.' : `It was last in contact on ${on(seen)}.`}`
        : seen == null ? `This gateway has never been in contact.${active ? '' : ' It has not been approved yet, so it cannot deliver anything.'}`
        : late ? `This gateway was last in contact on ${on(seen)}, ${ago(t - seen)}. After ${span(limit)} without contact Tropos treats a gateway as out of contact.${active ? '' : ' Its key waits for approval, and until then it cannot deliver anything.'}`
        : `This gateway was in contact within the last ${span(limit)}, as it should be.${active ? '' : ' Its key waits for approval, and until then it cannot deliver anything.'}`, LOG, OWN);
      say('value:delivery', 'observation', r.accepted == null ? `Tropos has never accepted a reading from it.${equipment.length ? '' : ' No equipment is connected to it in Tropos, so none is expected.'}`
        : `Tropos last accepted readings from it on ${on(r.accepted)}.${r.newest == null ? '' : ` The newest usable reading of the equipment that is connected now was measured on ${on(r.newest)}.`}${equipment.length ? '' : ' No equipment is connected to it at present, so no further reading is expected.'}`, LOG, 'By the clock of Tropos Core for the delivery, and by the clock of the gateway for the measurement.');

      const health = g.last_health as { receivedAt?: string; queueDepth?: number; oldestUnacknowledgedAt?: string | null } | null, waiting = !ended && health?.oldestUnacknowledgedAt && (health.queueDepth ?? 0) > 0;
      const stretch = (x: Stretch) => (x.open ? `from ${on(x.from)} until now` : `from ${on(x.from)} to ${on(x.to)}`), latest = (xs: Stretch[]) => named([...xs].reverse().map(stretch), NAMED);
      const READ = `The readings that arrived, by the moment of measuring. A gap is a stretch of more than ${span(limit)} without a usable reading.`;
      if (gaps && !ended) {
        const minute = (x: number) => Math.floor(x / 60_000) * 60_000, sum = (xs: Stretch[]) => xs.reduce((a, x) => a + minute(x.to) - minute(x.from), 0), total = sum(gaps.silent), failed = gaps.silent.filter((x) => x.failed).length; // as a reader adds up the times that are shown
        say('value:gaps', 'observation', gaps.silent.length ? `Since ${on(from)} there ${gaps.silent.length === 1 ? 'is one gap' : `are ${gaps.silent.length} gaps`} in which no usable reading of any equipment exists, ${span(total)}${gaps.silent.length === 1 ? '' : ' together'}: ${latest(gaps.silent)}.${gaps.silent[0]!.from < from! ? ` ${gaps.silent.length === 1 ? 'It' : 'The first of them'} had begun before the time that is looked through.` : ''}${failed ? ` ${gaps.silent.length === 1 ? 'The gateway ran in this time' : failed === gaps.silent.length ? 'The gateway ran in all of them' : `The gateway ran in ${failed} of them`}, and what it recorded was not usable.` : ''} That the readings are missing does not say that nothing was generated.`
          : `Since ${on(from)} there is no gap of more than ${span(limit)} in the readings as a whole.`, READ, OWN);
        for (const e of equipment.filter((x) => gaps.unread.has(x.deviceId))) {
          const own = gaps.unread.get(e.deviceId)!, like = equipment.filter((x) => x.kind === e.kind).length, last = gaps.lastGood.get(e.deviceId);
          say(`value:equipment#${e.deviceId}`, 'observation', `While there were readings of other equipment, usable readings of ${like > 1 ? `one of its ${like} ${KIND[e.kind] ?? 'device'}s` : `its ${KIND[e.kind] ?? 'device'}`} are missing for ${many(own.length, 'stretch', 'stretches')}, ${span(sum(own))}${own.length === 1 ? '' : ' together'}: ${latest(own)}.${last == null ? ' None has arrived in all this time.' : ''} That does not say whether the equipment worked.`, READ, OWN);
        }
      }
      if (r.lost.length) {
        const n = r.lost.reduce((a, x) => a + Number(x.observations), 0), why = [...new Set(r.lost.map((x) => LOST[s(x.reason)] ?? 'its storage failed'))];
        say('value:lost', 'observation', `The gateway reported that ${many(n, 'reading')} measured between ${on(r.lost[0]!.from_at)} and ${on(r.lost.map((x) => x.to_at).sort((a, b) => ms(b)! - ms(a)!)[0])} ${n === 1 ? 'was' : 'were'} lost, because ${named(why, 3)}. ${n === 1 ? 'It' : 'They'} will not arrive any more.`, 'What the gateway reported about itself.', 'Only the losses that the gateway could count.');
      }
      if (r.damaged) say('value:damaged', 'observation', `The gateway reported ${many(r.damaged, 'damage', 'damages')} of its storage. How many readings were lost with ${r.damaged === 1 ? 'it' : 'them'} is not known.`, 'What the gateway reported about itself.', 'The number is not known to anybody.');
      if (waiting) say('value:waiting', 'observation', `In its last accepted report, of ${on(health!.receivedAt)}, the gateway still held ${many(health!.queueDepth!, 'reading')} that it had not delivered, the oldest from ${on(health!.oldestUnacknowledgedAt)}. A gap can still be filled by them.`, 'What the gateway reported about itself.', late ? 'The report is older than the last contact should be, so this may have changed.' : 'It may have changed since the report.');

      const open = gaps && !ended ? [...gaps.silent, ...[...gaps.unread.values()].flat()] : [];
      if (gaps && !ended && open.length) {
        // A gateway that is in contact now has power and a connection: they do not explain a gap that is still open.
        const now_ = !late && open.some((x) => x.open), past = gaps.silent.some((x) => !x.failed && (late || !x.open)), equipmentToo = gaps.unread.size > 0 || now_ || gaps.silent.some((x) => x.failed), CAUSE = 'What usually explains such a gap.', NOBODY = 'Nobody has confirmed it.', APART = 'What tells the possible causes apart.', IDEA = 'A suggestion. Nothing was ordered.';
        if (equipmentToo) say('cause:equipment', 'hypothesis', `${now_ ? 'The gateway is in contact' : 'The gateway ran'}, so the equipment could ${now_ ? 'be' : 'have been'} switched off, or the cable, the address or the settings between the two could be wrong.`, CAUSE, NOBODY);
        if (past) say('cause:connection', 'hypothesis', `The connection of the site or the power of the gateway could have been interrupted${now_ ? ' in the gaps that are over' : ''}. A gateway that still ran kept its readings and sends them when it is back, unless its storage was full.`, CAUSE, NOBODY);
        if (gaps.silent.length) say('cause:standby', 'hypothesis', 'Equipment that switches itself off, as some inverters do at night, gives no reading either.', CAUSE, NOBODY);
        if (equipmentToo) say('check:equipment', 'check', 'Somebody could compare the display of the equipment with what Tropos shows, and check the cable and the address between it and the gateway.', APART, IDEA);
        if (past) say('check:gateway', 'check', 'Somebody could look whether the gateway has power and a network connection, and whether the times of the gaps are nights or known interruptions of the supply.', APART, IDEA);
      }
      const unknown = [...(open.length ? ['Whether the plant generated during the gaps: a reading that is missing is not zero output, and not a fault.', 'Why readings are missing.'] : []), ...(open.some((x) => x.open) ? ['Whether the readings of a gap that is still open will arrive.'] : []),
        ...(!gaps && !ended ? ['Whether the plant generates: nothing at it is read through this gateway.'] : [])];
      const about: EvidenceRef = { ref, product: 'edge', kind: 'gateway', entity: { kind: 'edge_gateway', id }, period: null, source: 'The contacts, deliveries and reports of the gateway, as Tropos Core recorded them.',
        freshness: { state: late ? 'behind' : 'current', asOf: now.toISOString(), text: late ? (seen == null ? 'The gateway has never been in contact.' : `Nothing is known from the gateway after ${on(seen)}.`) : `Times are on the clock of the site (${zone}).` },
        validity: r.accepted == null ? 'not_proven' : 'valid', coverage: null, methodology: null, limitations: ['It shows when readings arrived and for which times they are missing. It is no finding about the plant.'], link: '#/edge' };
      return { about, statements, unknown, dataClass: g.record_kind === 'synthetic' ? 'synthetic' : 'customer' } satisfies Item;
    } };
}
