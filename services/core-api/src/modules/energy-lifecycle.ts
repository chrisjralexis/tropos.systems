// C.10.6: the end of a facility, and equipment that took the place of other equipment.
//
//   Closing (B25)          A facility is closed for good, or a closing is taken back. Asked for by one person with a reason and the last
//                          day of operation, decided by another. A closed facility keeps everything it has, takes nothing new
//                          (migrations 0093 and 0094 refuse it for every writer). It is no capacity and no site of the portfolio any
//                          more; what it generated while it was in service stays in the totals of that time.
//   Recommissioning (B39)  Equipment that replaced other equipment gets a checklist and an acceptance of its own, by the rules of the
//                          facility's commissioning (same items, same evidence, two people). The facility's date and records stay.
//
// What must be tested on replaced equipment, and what a facility must fulfil before it is closed, is decided by the responsible
// engineer and by REAP's policy. Tropos asks for a result for each item and for a reason; it names what is still open, and judges nothing.
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import { localDate } from '@tropos/shared';
import type { Deps, Env } from './common';
import { audit, body, iso, newId, requireAuth } from './common';
import { siteAllowed, type Principal } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';
import { ACCEPTOR_ROLES, COMMISSIONING_ITEMS, evidenceProblems, evidenceRefs, guarded, merged, Save, STANDARD_REFERENCE, type Q } from './energy-commissioning';

type Row = Record<string, unknown>;
const s = (v: unknown) => v as string;
const day = (v: unknown) => (v == null ? null : String(v instanceof Date ? v.toISOString() : v).slice(0, 10));

/** What is still going on at a facility. Each must be finished by the people whose work it is; closing never ends it for them. */
const OPEN_WORK: { key: string; label: string; sql: string }[] = [
  { key: 'work_orders', label: 'work orders that are not done or cancelled', sql: `SELECT count(*)::int AS n FROM work_orders WHERE energy_site_id=$1 AND state NOT IN ('done','cancelled')` },
  { key: 'visits', label: 'technician visits that are not finished', sql: `SELECT count(*)::int AS n FROM service_visits WHERE energy_site_id=$1 AND state NOT IN ('verified','closed','cancelled')` },
  { key: 'maintenance_plans', label: 'maintenance plans that still create work', sql: 'SELECT count(*)::int AS n FROM maintenance_plans WHERE energy_site_id=$1 AND active' },
  { key: 'gateways', label: 'Edge gateways that are not revoked', sql: `SELECT count(*)::int AS n FROM edge_gateways WHERE energy_site_id=$1 AND status NOT IN ('revoked','decommissioned')` },
  { key: 'commissioning', label: 'commissioning records, attestations or corrections without a decision', sql: `SELECT ((SELECT count(*) FROM energy_commissioning_records WHERE energy_site_id=$1 AND status IN ('draft','submitted'))
      + (SELECT count(*) FROM energy_recommissioning_records WHERE energy_site_id=$1 AND status IN ('draft','submitted')) + (SELECT count(*) FROM energy_legacy_commissioning WHERE energy_site_id=$1 AND status='pending')
      + (SELECT count(*) FROM energy_commissioning_corrections WHERE energy_site_id=$1 AND status='requested'))::int AS n` },
];
const openWork = async (q: Q, siteId: string) => {
  const out: { key: string; label: string; count: number }[] = [];
  for (const w of OPEN_WORK) { const n = Number((await q.query<Row>(w.sql, [siteId])).rows[0]!.n); if (n) out.push({ key: w.key, label: w.label, count: n }); }
  return out;
};
const SITE = `SELECT id, tenant_id, name, coalesce(timezone, 'UTC') AS timezone, commissioned_on::text AS commissioned_on, closed_on::text AS closed_on FROM energy_sites WHERE id=$1`;
const lastReadingOn = async (q: Q, x: Row) => {
  const r = (await q.query<Row>(`SELECT max(interval_start) AS t FROM energy_intervals WHERE energy_site_id=$1 AND quality <> 'missing'`, [x.id])).rows[0];
  return r?.t ? localDate(new Date(s(r.t)), s(x.timezone)) : null;
};
const closureDto = (k: Row) => ({
  id: s(k.id), kind: s(k.kind), closedOn: day(k.closed_on), reason: s(k.reason), evidenceDocumentId: (k.evidence_document_id as string | null) ?? null, status: s(k.status),
  requestedBy: s(k.requested_by), requestedAt: iso(k.requested_at), decidedBy: (k.decided_by as string | null) ?? null, decidedAt: iso(k.decided_at), decisionNote: (k.decision_note as string | null) ?? null,
});
const recordDto = (r: Row) => ({
  id: s(r.id), siteId: s(r.energy_site_id), deviceId: s(r.device_id), replacedDeviceId: s(r.replaced_device_id), status: s(r.status), items: merged(r.checklist), standardReference: s(r.standard_reference),
  preparedBy: s(r.prepared_by), preparedAt: iso(r.prepared_at), submittedAt: iso(r.submitted_at), decidedBy: (r.decided_by as string | null) ?? null, decidedAt: iso(r.decided_at),
  decisionNote: (r.decision_note as string | null) ?? null, acceptedOn: day(r.accepted_on),
});

export function registerEnergyLifecycle(app: Hono<Env>, deps: Deps) {
  // As for the facility's commissioning: only a development profile without a scanner may use files that were never scanned.
  const allowUnscanned = ['development', 'test'].includes(deps.cfg.TROPOS_ENV) && deps.scanner.kind === 'none';
  const tx = <T,>(p: Principal, tenantId: unknown, fn: (q: Q) => Promise<T>) => guarded(() => deps.db.tx({ tenantIds: [s(tenantId)], userId: p.userId }, async (q) => {
    if (allowUnscanned) await q.query(`SELECT set_config('tropos.allow_unscanned_evidence', 'on', true)`);
    return fn(q as unknown as Q);
  }));
  const decides = (p: Principal, x: Row) => p.memberships.some((m) => m.tenantId === x.tenant_id && ACCEPTOR_ROLES.has(m.role));
  const prepares = (p: Principal, x: Row) => siteAllowed(p, 'energy.write', s(x.tenant_id), s(x.id)) || siteAllowed(p, 'workorders.write', s(x.tenant_id), s(x.id));
  const asks = (p: Principal, x: Row) => decides(p, x) || siteAllowed(p, 'energy.write', s(x.tenant_id), s(x.id));
  /** The facility behind an id, for a person who may see it; anybody else is told that there is none. */
  async function siteFor(p: Principal, sql: string, id: string, what: string): Promise<{ site: Row; row: Row }> {
    const row = (await deps.db.sys((q) => q.query<Row>(sql, [id]))).rows[0];
    const siteId = s(row?.energy_site_id ?? row?.id);
    if (!row || !siteAllowed(p, 'energy.read', s(row.tenant_id), siteId)) throw notFound(what);
    return { row, site: { id: siteId, tenant_id: row.tenant_id } };
  }
  const log = (q: Q, c: Context<Env>, x: Row, action: string, detail: Record<string, unknown>) =>
    audit(q as never, c, { tenantId: s(x.tenant_id), action, category: 'energy', targetType: 'energy_site', targetId: s(x.id), detail });

  app.get('/v1/energy/sites/:id/lifecycle', async (c) => {
    const p = requireAuth(c);
    const { site: x } = await siteFor(p, 'SELECT id, tenant_id FROM energy_sites WHERE id=$1', c.req.param('id'), 'energy site');
    const out = await tx(p, x.tenant_id, async (q) => {
      const cur = (await q.query<Row>(SITE, [x.id])).rows[0]!;
      const requests = (await q.query<Row>('SELECT * FROM energy_site_closures WHERE energy_site_id=$1 ORDER BY requested_at DESC', [x.id])).rows;
      const pairs = (await q.query<Row>(`SELECT n.id, n.kind, n.manufacturer, n.model, n.serial, o.id AS old_id, o.manufacturer AS old_manufacturer, o.model AS old_model, o.serial AS old_serial, o.decommissioned_on::text AS replaced_on
        FROM energy_devices o JOIN energy_devices n ON n.id=o.replaced_by WHERE o.energy_site_id=$1 ORDER BY o.decommissioned_on DESC NULLS LAST, n.id`, [x.id])).rows;
      const records = (await q.query<Row>('SELECT * FROM energy_recommissioning_records WHERE energy_site_id=$1 ORDER BY prepared_at DESC', [x.id])).rows;
      const refs = [...new Set([...records.flatMap((r) => evidenceRefs(merged(r.checklist))), ...requests.map((k) => s(k.evidence_document_id)).filter(Boolean)])];
      const docs = refs.length ? (await q.query<Row>(`SELECT id, filename, state, scan_status, deleted_at FROM documents WHERE id = ANY($1) AND owner_type='energy_site' AND owner_id=$2`, [refs, x.id])).rows : [];
      return { cur, requests, pairs, records, docs, open: await openWork(q, s(x.id)), last: await lastReadingOn(q, cur) };
    });
    const today = localDate(deps.now(), s(out.cur.timezone));
    return c.json({
      siteId: x.id, state: out.cur.closed_on ? 'closed' : out.cur.commissioned_on && s(out.cur.commissioned_on) <= today ? 'operating' : 'planned', closedOn: out.cur.closed_on ?? null, commissionedOn: out.cur.commissioned_on ?? null,
      today, lastReadingOn: out.last, openWork: out.open, requests: out.requests.map(closureDto),
      replacements: out.pairs.map((d) => ({ deviceId: d.id, kind: d.kind, device: `${s(d.manufacturer)} ${s(d.model)}`, serial: d.serial, replacedDeviceId: d.old_id, replaced: `${s(d.old_manufacturer)} ${s(d.old_model)}`, replacedSerial: d.old_serial,
        replacedOn: d.replaced_on ?? null, records: out.records.filter((r) => r.device_id === d.id).map(recordDto) })),
      evidence: Object.fromEntries(out.docs.map((d) => [s(d.id), { filename: (d.filename as string | null) ?? null, state: s(d.state), scanStatus: s(d.scan_status), deleted: !!d.deleted_at }])),
      template: COMMISSIONING_ITEMS, standardReference: STANDARD_REFERENCE, canPrepare: prepares(p, x), canAsk: asks(p, x), canDecide: decides(p, x), userId: p.userId,
    });
  });

  // ── Closing and reopening ──
  const Ask = z.object({ kind: z.enum(['close', 'reopen']), closedOn: z.iso.date().optional(), reason: z.string().trim().min(20).max(2000), evidenceDocumentId: z.string().max(80).optional() }).strict();
  /** The rules that a date must fulfil: facts Tropos holds, checked when it is asked for and again when it is decided. */
  async function checkClosing(q: Q, cur: Row, closedOn: string) {
    if (cur.closed_on) throw new ApiError('conflict', `this facility is already closed (${s(cur.closed_on)})`);
    if (closedOn > localDate(deps.now(), s(cur.timezone))) throw new ApiError('unprocessable', 'the last day of operation cannot be in the future');
    if (cur.commissioned_on && closedOn < s(cur.commissioned_on)) throw new ApiError('unprocessable', `the last day of operation cannot be before the facility was commissioned (${s(cur.commissioned_on)})`);
    const last = await lastReadingOn(q, cur);
    if (last && closedOn < last) throw new ApiError('unprocessable', `this facility has readings up to ${last}; its last day of operation cannot be earlier`);
    const open = await openWork(q, s(cur.id));
    if (open.length) throw new ApiError('conflict', `finish this first: ${open.map((o) => `${o.label} (${o.count})`).join('; ')}`);
  }
  app.post('/v1/energy/sites/:id/closures', async (c) => {
    const p = requireAuth(c);
    const { site: x } = await siteFor(p, 'SELECT id, tenant_id FROM energy_sites WHERE id=$1', c.req.param('id'), 'energy site');
    if (!asks(p, x)) throw new ApiError('forbidden', 'the energy manager, the owner\'s representative or the organisation administrator asks for a closing');
    const req = await body(c, Ask);
    if (req.kind === 'close' && !req.closedOn) throw new ApiError('bad_request', 'closing needs the last day of operation (closedOn)');
    const out = await tx(p, x.tenant_id, async (q) => {
      const cur = (await q.query<Row>(`${SITE} FOR UPDATE`, [x.id])).rows[0]!;
      if ((await q.query<Row>(`SELECT 1 FROM energy_site_closures WHERE energy_site_id=$1 AND status='requested'`, [x.id])).rows[0]) throw new ApiError('conflict', 'a request for this facility is already waiting for a decision');
      if (req.kind === 'close') await checkClosing(q, cur, req.closedOn!);
      else if (!cur.closed_on) throw new ApiError('conflict', 'this facility is not closed');
      if (req.evidenceDocumentId) {
        const bad = await evidenceProblems(q, s(x.tenant_id), s(x.id), [req.evidenceDocumentId], true, allowUnscanned);
        if (bad.length) throw new ApiError('unprocessable', `evidence: ${bad.join('; ')}`);
      }
      const id = newId('esc');
      const k = (await q.query<Row>(`INSERT INTO energy_site_closures (id, tenant_id, energy_site_id, kind, closed_on, reason, evidence_document_id, status, requested_by, requested_at) VALUES ($1,$2,$3,$4,$5,$6,$7,'requested',$8,$9) RETURNING *`,
        [id, x.tenant_id, x.id, req.kind, req.kind === 'close' ? req.closedOn : cur.closed_on, req.reason, req.evidenceDocumentId ?? null, p.userId, deps.now().toISOString()])).rows[0]!;
      await log(q, c, x, `energy.site.${req.kind}_requested`, { requestId: id, closedOn: day(k.closed_on), evidenceDocumentId: req.evidenceDocumentId ?? null });
      return k;
    });
    return c.json(closureDto(out), 201);
  });

  const Decide = z.object({ decision: z.enum(['applied', 'rejected', 'withdrawn']), note: z.string().trim().max(2000).optional() }).strict();
  app.post('/v1/energy/closures/:id/decision', async (c) => {
    const p = requireAuth(c);
    const { site: x, row } = await siteFor(p, 'SELECT id AS request_id, tenant_id, energy_site_id, requested_by FROM energy_site_closures WHERE id=$1', c.req.param('id'), 'request');
    const d = await body(c, Decide);
    if (d.decision !== 'withdrawn' && !decides(p, x)) throw new ApiError('forbidden', 'the owner\'s representative, the energy manager or the organisation administrator decides a closing');
    if (d.decision === 'withdrawn' ? row.requested_by !== p.userId : row.requested_by === p.userId) throw new ApiError('forbidden', d.decision === 'withdrawn' ? 'only the person who asked can withdraw the request' : 'the person who asked cannot decide the request');
    if (d.decision === 'rejected' && (!d.note || d.note.length < 5)) throw new ApiError('bad_request', 'a rejection needs the reason (note)');
    const out = await tx(p, x.tenant_id, async (q) => {
      const cur = (await q.query<Row>(`${SITE} FOR UPDATE`, [x.id])).rows[0]!;
      const k = (await q.query<Row>('SELECT * FROM energy_site_closures WHERE id=$1 FOR UPDATE', [row.request_id])).rows[0]!;
      if (k.status !== 'requested') throw new ApiError('conflict', `this request is ${s(k.status)}`);
      const on = day(k.closed_on)!;
      if (d.decision === 'applied' && k.kind === 'close') await checkClosing(q, cur, on);
      if (d.decision === 'applied' && k.kind === 'reopen' && cur.closed_on !== on) throw new ApiError('conflict', 'the facility is not closed as it was when this was asked for');
      const done = (await q.query<Row>(`UPDATE energy_site_closures SET status=$2, decided_by=$3, decided_at=$4, decision_note=$5, applied_txid=CASE WHEN $2='applied' THEN txid_current() END WHERE id=$1 RETURNING *`,
        [k.id, d.decision, p.userId, deps.now().toISOString(), d.note ?? null])).rows[0]!;
      if (d.decision === 'applied') await q.query('UPDATE energy_sites SET closed_on=$2 WHERE id=$1', [x.id, k.kind === 'close' ? on : null]);
      await log(q, c, x, `energy.site.${s(k.kind)}_${d.decision}`, { requestId: k.id, closedOn: on });
      return done;
    });
    return c.json({ ...closureDto(out), siteId: x.id, note: d.decision !== 'applied' ? 'Nothing about the facility has changed.'
      : out.kind === 'close' ? 'Closed. Its history stays readable; it takes no new work, equipment or data, and is no longer one of the operating facilities of the portfolio.' : 'Reopened. It is in the portfolio again. Connections to data sources stay off until a person enables them.' });
  });

  // ── Acceptance of replacement equipment ──
  const RECORD = 'SELECT id AS record_id, tenant_id, energy_site_id, prepared_by FROM energy_recommissioning_records WHERE id=$1';
  app.post('/v1/energy/devices/:id/recommissioning', async (c) => {
    const p = requireAuth(c);
    const { site: x, row } = await siteFor(p, 'SELECT id AS device_id, tenant_id, energy_site_id FROM energy_devices WHERE id=$1', c.req.param('id'), 'device');
    if (!prepares(p, x)) throw new ApiError('forbidden', 'energy.write or workorders.write on this facility is required to prepare a recommissioning record');
    const req = await body(c, Save);
    if (new Set(req.items.map((i) => i.key)).size !== req.items.length) throw new ApiError('bad_request', 'each checklist item may appear once');
    const out = await tx(p, x.tenant_id, async (q) => {
      const cur = (await q.query<Row>(`${SITE} FOR UPDATE`, [x.id])).rows[0]!;
      if (cur.closed_on) throw new ApiError('conflict', `this facility was closed on ${s(cur.closed_on)}`);
      const old = (await q.query<Row>('SELECT id FROM energy_devices WHERE replaced_by=$1 AND energy_site_id=$2 ORDER BY decommissioned_on DESC NULLS LAST LIMIT 1', [row.device_id, x.id])).rows[0];
      if (!old) throw new ApiError('conflict', 'this equipment is not recorded as a replacement; the facility\'s own commissioning covers it');
      const bad = await evidenceProblems(q, s(x.tenant_id), s(x.id), evidenceRefs(req.items), false);
      if (bad.length) throw new ApiError('unprocessable', `evidence must be a live document of this facility: ${bad.join('; ')}`);
      const rec = (await q.query<Row>(`SELECT * FROM energy_recommissioning_records WHERE device_id=$1 AND status <> 'rejected' FOR UPDATE`, [row.device_id])).rows[0];
      if (rec?.status === 'accepted') throw new ApiError('conflict', 'this equipment has already been accepted');
      if (rec?.status === 'submitted') throw new ApiError('conflict', 'the submitted record is waiting for a decision and cannot be changed');
      if (rec && rec.prepared_by !== p.userId) throw new ApiError('conflict', 'another person is preparing the record for this equipment');
      const items = JSON.stringify(merged([...(rec ? merged(rec.checklist) : []).filter((i) => !req.items.some((n) => n.key === i.key)), ...req.items]));
      if (rec) {
        const r = (await q.query<Row>('UPDATE energy_recommissioning_records SET checklist=$2 WHERE id=$1 RETURNING *', [rec.id, items])).rows[0]!;
        await log(q, c, x, 'energy.recommissioning.updated', { recordId: rec.id, deviceId: row.device_id, items: req.items.map((i) => ({ key: i.key, result: i.result })) });
        return r;
      }
      const r = (await q.query<Row>(`INSERT INTO energy_recommissioning_records (id, tenant_id, energy_site_id, device_id, replaced_device_id, status, checklist, standard_reference, prepared_by, prepared_at) VALUES ($1,$2,$3,$4,$5,'draft',$6,$7,$8,$9) RETURNING *`,
        [newId('erc'), x.tenant_id, x.id, row.device_id, old.id, items, STANDARD_REFERENCE, p.userId, deps.now().toISOString()])).rows[0]!;
      await log(q, c, x, 'energy.recommissioning.created', { recordId: r.id, deviceId: row.device_id, replacedDeviceId: old.id });
      return r;
    });
    return c.json(recordDto(out), 201);
  });
  app.post('/v1/energy/recommissioning/:id/submit', async (c) => {
    const p = requireAuth(c);
    const { site: x, row } = await siteFor(p, RECORD, c.req.param('id'), 'recommissioning record');
    if (row.prepared_by !== p.userId) throw new ApiError('forbidden', 'only the person preparing the record can submit it');
    const out = await tx(p, x.tenant_id, async (q) => {
      const r = (await q.query<Row>('SELECT * FROM energy_recommissioning_records WHERE id=$1 FOR UPDATE', [row.record_id])).rows[0]!;
      if (r.status !== 'draft') throw new ApiError('conflict', `this record is ${s(r.status)}; only a draft can be submitted`);
      const untested = merged(r.checklist).filter((i) => i.result === 'not_tested').map((i) => i.key);
      if (untested.length) throw new ApiError('unprocessable', `every item needs a result before submission (pass, fail or not applicable): ${untested.join(', ')}`);
      const done = (await q.query<Row>(`UPDATE energy_recommissioning_records SET status='submitted', submitted_at=$2 WHERE id=$1 RETURNING *`, [r.id, deps.now().toISOString()])).rows[0]!;
      await log(q, c, x, 'energy.recommissioning.submitted', { recordId: r.id, deviceId: r.device_id });
      return done;
    });
    return c.json(recordDto(out));
  });
  const Accept = z.object({ decision: z.enum(['accepted', 'rejected']), note: z.string().trim().max(2000).optional(), acceptedOn: z.iso.date().optional() }).strict();
  app.post('/v1/energy/recommissioning/:id/decision', async (c) => {
    const p = requireAuth(c);
    const { site: x, row } = await siteFor(p, RECORD, c.req.param('id'), 'recommissioning record');
    if (!decides(p, x)) throw new ApiError('forbidden', 'the owner\'s representative, the energy manager or the organisation administrator accepts replacement equipment');
    if (row.prepared_by === p.userId) throw new ApiError('forbidden', 'the person who prepared the record cannot decide it');
    const d = await body(c, Accept);
    if (d.decision === 'rejected' && (!d.note || d.note.length < 5)) throw new ApiError('bad_request', 'a rejection needs the reason (note)');
    if (d.decision === 'accepted' && !d.acceptedOn) throw new ApiError('bad_request', 'an acceptance needs its date (acceptedOn)');
    const out = await tx(p, x.tenant_id, async (q) => {
      const cur = (await q.query<Row>(`${SITE} FOR SHARE`, [x.id])).rows[0]!;
      const r = (await q.query<Row>('SELECT r.*, o.decommissioned_on::text AS replaced_on FROM energy_recommissioning_records r JOIN energy_devices o ON o.id=r.replaced_device_id WHERE r.id=$1 FOR UPDATE OF r', [row.record_id])).rows[0]!;
      if (r.status !== 'submitted') throw new ApiError('conflict', `this record is ${s(r.status)}; only a submitted record can be decided`);
      if (d.decision === 'accepted') {
        const failed = merged(r.checklist).filter((i) => i.result === 'fail').map((i) => i.key);
        if (failed.length) throw new ApiError('unprocessable', `a record with failed items cannot be accepted: ${failed.join(', ')}`);
        const today = localDate(deps.now(), s(cur.timezone));
        if (d.acceptedOn! > today) throw new ApiError('unprocessable', 'the acceptance date cannot be in the future');
        // Replacements recorded before C.10.6 carry the UTC day, which can be the day after: then the present day is early enough.
        if (r.replaced_on && s(r.replaced_on) <= today && d.acceptedOn! < s(r.replaced_on)) throw new ApiError('unprocessable', `the acceptance date cannot be before the replacement (${s(r.replaced_on)})`);
      }
      const done = (await q.query<Row>('UPDATE energy_recommissioning_records SET status=$2, decided_by=$3, decided_at=$4, decision_note=$5, accepted_on=$6 WHERE id=$1 RETURNING *',
        [r.id, d.decision, p.userId, deps.now().toISOString(), d.note ?? null, d.decision === 'accepted' ? d.acceptedOn : null])).rows[0]!;
      await log(q, c, x, `energy.recommissioning.${d.decision}`, { recordId: r.id, deviceId: r.device_id, acceptedOn: d.decision === 'accepted' ? d.acceptedOn : null });
      return done;
    });
    return c.json({ ...recordDto(out), note: d.decision === 'accepted' ? 'Accepted. The commissioning of the facility and its date are unchanged.' : 'Rejected. A new record can be prepared; this one is kept.' });
  });
}
