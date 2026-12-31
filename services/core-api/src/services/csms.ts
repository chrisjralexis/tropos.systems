// CSMS ingestion: raw OCPP-J frames mirrored by a CSMS → message audit → charger state, CSMS transactions,
// Tropos session progress, offline recovery and energy reconciliation.
//
// Guarantees:
// • Every received frame is stored with its outcome (applied / duplicate / stale / unknown_station / …).
// • Redelivered frames are recognised (station + origin + message id + kind) and applied once.
// • Status older than what Tropos already observed is not applied (out-of-order delivery).
// • 2.0.1 TransactionEvent seqNo and the monotonic energy register guard against replays going backwards.
// • A transaction that ends after Tropos marked the session interrupted (offline charger) completes the
//   session at the CSMS meter values — it is never re-priced from estimates. Transactions with no Tropos
//   session (local RFID, CSMS-side start) are held as "unmatched" for an operator; nothing is billed for them.
// • Tropos does not send anything to chargers from this path.
import { canTransition, type SessionState } from '@tropos/shared';
import type { Deps } from '../modules/common';
import { audit, newId, num, sessionWh, systemActor } from '../modules/common';
import type { ChargingService } from './charging';
import { normalise, parseFrame, type ChargerEvent, type OcppVersion } from '../integrations/charging/ocpp';
import type { Queryable } from '../db/db';

type Row = Record<string, unknown>;
export interface CsmsWebhook { ocppConnectionName: string; event: 'message' | 'connected' | 'closed'; origin?: 'cs' | 'csms'; message?: string; info?: Record<string, string> }
export interface IngestResult { outcome: string; events: ChargerEvent['type'][]; messageId: number }

/** Energy difference tolerated between Tropos and CSMS totals (meter rounding). */
export const ENERGY_TOLERANCE = (wh: number) => Math.max(10, Math.round(wh * 0.005));
const PRE_CHARGING: SessionState[] = ['requested', 'authorising', 'handshake'];
const CONNECTOR: Record<string, string> = { available: 'available', occupied: 'inuse', charging: 'inuse', suspended: 'inuse', finishing: 'inuse', reserved: 'inuse', unavailable: 'offline', faulted: 'faulted' };

export function createCsmsIngest(deps: Deps, svc: ChargingService) {
  const actor = (source: string) => systemActor(`csms-${source}`);

  async function record(q: Queryable, m: Row): Promise<number> {
    const r = await q.query<{ id: string }>(`INSERT INTO csms_messages (source,station_id,tenant_id,charger_id,event,origin,frame_kind,msg_id,action,raw,normalised,outcome,detail,received_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
      [m.source, m.station, m.tenantId ?? null, m.chargerId ?? null, m.event, m.origin ?? null, m.kind ?? null, m.msgId ?? null, m.action ?? null, m.raw, JSON.stringify(m.normalised ?? []), m.outcome, m.detail ?? null, deps.now().toISOString()]);
    return Number(r.rows[0]!.id);
  }

  // Frames from one charger are applied strictly one at a time, in arrival order. Without this, two frames for
  // the same transaction (e.g. MeterValues racing StopTransaction, or a redelivery racing the original) could
  // both read "no row yet" and collide on the unique indexes, or apply out of order.
  // Two layers: this in-process chain (cheap ordering within one instance) and, for several API instances,
  // a per-station PostgreSQL advisory lock held for the whole frame's transaction (ingestOne). Phase 5.5
  // resolves R-01 this way; tested with two instances in test/csms-multi-instance.test.ts.
  const chains = new Map<string, Promise<unknown>>();
  function ingest(source: string, body: CsmsWebhook): Promise<IngestResult> {
    const key = `${source}:${String(body.ocppConnectionName ?? '').slice(0, 64)}`;
    const prev = chains.get(key) ?? Promise.resolve();
    const run = prev.catch(() => undefined).then(() => ingestOne(source, body));
    chains.set(key, run);
    void run.catch(() => undefined).finally(() => { if (chains.get(key) === run) chains.delete(key); });
    return run;
  }

  async function ingestOne(source: string, body: CsmsWebhook): Promise<IngestResult> {
    const station = String(body.ocppConnectionName ?? '').slice(0, 64);
    const { result, touched } = await deps.db.sys(async (q) => {
      // Cross-instance serialisation per (source, station); released at commit or rollback.
      await q.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`tropos.csms:${source}:${station}`]);
      return ingestLocked(q, source, station, body);
    });
    for (const sid of touched) await settle(sid, source);
    return result;
  }

  async function ingestLocked(tq: Queryable, source: string, station: string, body: CsmsWebhook): Promise<{ result: IngestResult; touched: string[] }> {
    const run = <T>(fn: (q: Queryable) => Promise<T>) => fn(tq);
    const done = (result: IngestResult, touched: string[] = []) => ({ result, touched });
    const raw = body.event === 'message' ? String(body.message ?? '') : JSON.stringify({ event: body.event, info: body.info ?? null });
    const charger = (await run((q) => q.query<Row>('SELECT id, tenant_id, protocol FROM chargers WHERE ocpp_id=$1', [station]))).rows[0];
    const base = { source, station, tenantId: charger?.tenant_id, chargerId: charger?.id, event: body.event, origin: body.origin, raw: raw.slice(0, 65_536) };
    if (!charger) return done({ outcome: 'unknown_station', events: [], messageId: await run((q) => record(q, { ...base, outcome: 'unknown_station' })) });
    const now = deps.now().toISOString();
    if (body.event !== 'message') {
      const id = await run(async (q) => {
        if (body.event === 'connected') await q.query('UPDATE chargers SET last_seen_at=$2 WHERE id=$1', [charger.id, now]);
        // C.5.4 (journey A, JRN-A-01): the station's connection to the CSMS closed while energy was flowing. Tropos
        // can no longer observe or stop the session, so it is marked interrupted (never completed or priced from an
        // estimate). It completes later at the CSMS meter values when the station reconnects and reports the
        // transaction's end (see tx_ended below). "finishing" sessions already have their final meter value and are
        // left to finalise.
        if (body.event === 'closed') {
          const hit = (await q.query<Row>(`UPDATE charging_sessions SET state='interrupted' WHERE charger_id=$1 AND state IN ('charging','suspended') RETURNING id, tenant_id`, [charger.id])).rows;
          for (const s of hit) await audit(q, actor(source), { tenantId: s.tenant_id as string, action: 'charging.session.interrupted', category: 'charger', targetType: 'session', targetId: s.id as string, detail: { reason: 'station connection closed' } });
        }
        return record(q, { ...base, outcome: 'applied' });
      });
      return done({ outcome: 'applied', events: [], messageId: id });
    }
    const f = parseFrame(raw);
    if (!f) return done({ outcome: 'unparsed', events: [], messageId: await run((q) => record(q, { ...base, outcome: 'unparsed' })) });
    const version: OcppVersion = charger.protocol === 'ocpp2.0.1' ? '2.0.1' : '1.6';
    const meta = { ...base, kind: f.kind, msgId: f.id, action: f.kind === 'call' ? f.action : null };

    // Redelivery? (Reliable under the station lock: the original is committed before this frame is read.)
    const dup = (await run((q) => q.query('SELECT 1 FROM csms_messages WHERE source=$1 AND station_id=$2 AND origin IS NOT DISTINCT FROM $3 AND msg_id=$4 AND frame_kind=$5 AND outcome<>$6 LIMIT 1',
      [source, station, body.origin ?? null, f.id, f.kind, 'duplicate']))).rows[0];
    if (dup) return done({ outcome: 'duplicate', events: [], messageId: await run((q) => record(q, { ...meta, outcome: 'duplicate' })) });

    const pendingAction = f.kind === 'result'
      ? ((await run((q) => q.query<Row>(`SELECT action FROM csms_messages WHERE source=$1 AND station_id=$2 AND msg_id=$3 AND frame_kind='call' ORDER BY id DESC LIMIT 1`, [source, station, f.id]))).rows[0]?.action as string | undefined)
      : undefined;
    const events = normalise(version, f, pendingAction).map((e) => ('at' in e && !e.at ? { ...e, at: now } : e)) as ChargerEvent[];
    let outcome = events.length ? 'applied' : 'ignored';
    let detail: string | null = null;
    const touched: string[] = [];
    // A failing event must not abort the frame's audit record: apply inside a savepoint.
    await tq.query('SAVEPOINT tropos_events');
    try {
      for (const e of events) {
        const r = await apply(tq, source, station, charger, e, now);
        if (r === 'stale') outcome = 'stale';
        if (r && r.startsWith('ses_')) touched.push(r);
      }
      await tq.query('RELEASE SAVEPOINT tropos_events');
    } catch (err) {
      await tq.query('ROLLBACK TO SAVEPOINT tropos_events');
      outcome = 'error'; detail = (err as Error).message.slice(0, 500); touched.length = 0;
    }
    const id = await run((q) => record(q, { ...meta, normalised: events, outcome, detail }));
    return done({ outcome, events: events.map((e) => e.type), messageId: id }, touched);
  }

  /** Apply one event. Returns 'stale', a touched session id, or null. */
  async function apply(tq: Queryable, source: string, station: string, ch: Row, e: ChargerEvent, now: string): Promise<string | null> {
    const run = <T>(fn: (q: Queryable) => Promise<T>) => fn(tq);
    if (e.type === 'boot') {
      await run((q) => q.query('UPDATE chargers SET vendor=coalesce($2,vendor), model=coalesce($3,model), firmware=coalesce($4,firmware), last_seen_at=$5 WHERE id=$1', [ch.id, e.vendor, e.model, e.firmware, now]));
      return null;
    }
    if (e.type === 'heartbeat') { await run((q) => q.query('UPDATE chargers SET last_seen_at=$2 WHERE id=$1', [ch.id, now])); return null; }
    if (e.type === 'status') {
      return run(async (q) => {
        await q.query('UPDATE chargers SET last_seen_at=$2 WHERE id=$1', [ch.id, now]);
        const c = (await q.query<Row>('SELECT status_observed_at FROM connectors WHERE charger_id=$1 AND connector_no=$2', [ch.id, e.connectorNo])).rows[0];
        if (!c) return null;
        if (c.status_observed_at && new Date(c.status_observed_at as string).getTime() > new Date(e.at).getTime()) return 'stale';
        await q.query('UPDATE connectors SET status=$3, status_observed_at=$4 WHERE charger_id=$1 AND connector_no=$2', [ch.id, e.connectorNo, CONNECTOR[e.state], e.at]);
        const code = `ocpp:${e.errorCode ?? 'Faulted'}:c${e.connectorNo}`;
        if (e.state === 'faulted') {
          const open = (await q.query('SELECT 1 FROM alarms WHERE charger_id=$1 AND vendor_code=$2 AND cleared_at IS NULL', [ch.id, code])).rows[0];
          if (!open) await q.query(`INSERT INTO alarms (id,tenant_id,charger_id,vendor_code,severity,message,source,raised_at) VALUES ($1,$2,$3,$4,'major',$5,'reported',$6)`,
            [newId('alm'), ch.tenant_id, ch.id, code, `Connector ${e.connectorNo} faulted${e.errorCode ? ` (${e.errorCode}${e.vendorErrorCode ? ` / ${e.vendorErrorCode}` : ''})` : ''}${e.info ? `: ${e.info}` : ''}`.slice(0, 300), e.at]);
        } else if (e.state === 'available') {
          await q.query(`UPDATE alarms SET cleared_at=$3 WHERE charger_id=$1 AND vendor_code LIKE $2 AND cleared_at IS NULL`, [ch.id, `ocpp:%:c${e.connectorNo}`, e.at]);
        }
        return null;
      });
    }
    if (e.type === 'tx_id_assigned') {
      await run((q) => q.query(`UPDATE csms_transactions SET csms_tx_id=$3, pending_call_id=NULL WHERE source=$1 AND station_id=$2 AND pending_call_id=$4`, [source, station, e.txId, e.callId]));
      const t = (await run((q) => q.query<Row>('SELECT session_id FROM csms_transactions WHERE source=$1 AND station_id=$2 AND csms_tx_id=$3', [source, station, e.txId]))).rows[0];
      return (t?.session_id as string) ?? null;
    }
    if (e.type === 'tx_started') {
      return run(async (q) => {
        const ses = e.idTag ? (await q.query<Row>('SELECT id FROM charging_sessions WHERE ocpp_id_tag=$1 AND charger_id=$2', [e.idTag, ch.id])).rows[0] : undefined;
        const existing = e.txId ? (await q.query<Row>('SELECT id FROM csms_transactions WHERE source=$1 AND station_id=$2 AND csms_tx_id=$3', [source, station, e.txId])).rows[0] : undefined;
        if (existing) {
          await q.query(`UPDATE csms_transactions SET meter_start_wh=coalesce(meter_start_wh,$2), started_at=coalesce(started_at,$3), id_tag=coalesce(id_tag,$4), session_id=coalesce(session_id,$5) WHERE id=$1`, [existing.id, e.meterStartWh, e.at, e.idTag, ses?.id ?? null]);
        } else {
          await q.query(`INSERT INTO csms_transactions (id,source,station_id,tenant_id,charger_id,csms_tx_id,pending_call_id,connector_no,id_tag,session_id,meter_start_wh,meter_last_wh,started_at,last_event_at,offline_events,last_seq_no,reconciliation,created_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$12,$12,$13,$14,$15,$16)`,
            [newId('ctx'), source, station, ch.tenant_id, ch.id, e.txId, e.pendingCallId ?? null, e.connectorNo, e.idTag, ses?.id ?? null, e.meterStartWh, e.at, e.offline ? 1 : 0, e.seqNo, ses ? 'matched' : 'unmatched', now]);
        }
        if (!ses) return null;
        const s = (await q.query<Row>('SELECT * FROM charging_sessions WHERE id=$1 FOR UPDATE', [ses.id])).rows[0]!;
        if (PRE_CHARGING.includes(s.state as SessionState) && e.meterStartWh != null) {
          await q.query(`UPDATE charging_sessions SET state='charging', started_at=coalesce(started_at,$2), meter_start_wh=$3, last_meter_wh=$3, last_meter_at=$2 WHERE id=$1`, [s.id, e.at, e.meterStartWh]);
        }
        return s.id as string;
      });
    }
    // Meter and end events need the transaction.
    const t = (await run((q) => q.query<Row>('SELECT * FROM csms_transactions WHERE source=$1 AND station_id=$2 AND csms_tx_id=$3', [source, station, e.txId]))).rows[0];
    if (!t) {
      // Updated/Ended for a transaction Tropos never saw start (e.g. Tropos was unreachable): hold for review.
      await run((q) => q.query(`INSERT INTO csms_transactions (id,source,station_id,tenant_id,charger_id,csms_tx_id,connector_no,meter_last_wh,meter_stop_wh,last_event_at,ended_at,state,offline_events,last_seq_no,reconciliation,reconciliation_note,created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'unmatched','start of transaction not received',$15)`,
        [newId('ctx'), source, station, ch.tenant_id, ch.id, e.txId, e.type === 'tx_meter' ? e.connectorNo : null, e.type === 'tx_meter' ? e.energyWh : null, e.type === 'tx_ended' ? e.meterStopWh : null, e.at, e.type === 'tx_ended' ? e.at : null, e.type === 'tx_ended' ? 'ended' : 'open', e.offline ? 1 : 0, e.seqNo, now]));
      return null;
    }
    if (e.seqNo != null && t.last_seq_no != null && e.seqNo <= num(t.last_seq_no)) return 'stale';
    if (e.type === 'tx_meter') {
      return run(async (q) => {
        const forward = e.energyWh != null && (t.meter_last_wh == null || e.energyWh >= num(t.meter_last_wh));
        await q.query(`UPDATE csms_transactions SET meter_last_wh=CASE WHEN $2 THEN $3 ELSE meter_last_wh END, last_event_at=greatest(coalesce(last_event_at,$4),$4), offline_events=offline_events+$5, last_seq_no=coalesce($6,last_seq_no) WHERE id=$1`,
          [t.id, forward, e.energyWh, e.at, e.offline ? 1 : 0, e.seqNo]);
        if (t.session_id && forward) {
          await q.query(`UPDATE charging_sessions SET last_meter_wh=$2, last_power_w=coalesce($3,last_power_w), last_meter_at=$4 WHERE id=$1 AND state IN ('charging','suspended') AND (last_meter_wh IS NULL OR last_meter_wh <= $2)`, [t.session_id, e.energyWh, e.powerW, e.at]);
        }
        return null;
      });
    }
    // tx_ended
    return run(async (q) => {
      // Without a final reading the last one counts, when there is one after the start: the first reading alone is no end.
      const stop = e.meterStopWh ?? (t.meter_last_wh != null && (t.meter_start_wh == null || num(t.meter_last_wh) > num(t.meter_start_wh)) ? num(t.meter_last_wh) : null);
      const below = stop != null && t.meter_start_wh != null && stop < num(t.meter_start_wh); // the database keeps no such pair (0012): the frame failed as a whole, and the session went on for ever
      await q.query(`UPDATE csms_transactions SET state='ended', meter_stop_wh=$2, ended_at=$3, stop_reason=$4, last_event_at=$3, offline_events=offline_events+$5, last_seq_no=coalesce($6,last_seq_no) WHERE id=$1`,
        [t.id, below ? null : stop, e.at, e.reason, e.offline ? 1 : 0, e.seqNo]);
      if (!t.session_id) return null;
      const s = (await q.query<Row>('SELECT * FROM charging_sessions WHERE id=$1 FOR UPDATE', [t.session_id])).rows[0]!;
      // No final reading, and nothing after the one at the start (or none at the start either): the energy is not known. The session used to be completed with
      // 0 kWh and a price. It is held for a person, like one whose charger was lost, and nothing is charged.
      if (!['completed', 'failed', 'finishing'].includes(s.state as string) && (stop == null || below || s.meter_start_wh == null || stop < num(s.meter_start_wh))) {
        const why = s.meter_start_wh == null ? 'without a meter reading at the start' : stop == null ? 'without a meter reading after the start' : `with a meter reading (${stop} Wh) below the one at the start`;
        await q.query(`UPDATE csms_transactions SET reconciliation='energy_mismatch', reconciliation_note=$2 WHERE id=$1`, [t.id, `ended ${why}: the energy is not known and nothing was charged`]);
        if (canTransition(s.state as SessionState, 'interrupted')) await q.query(`UPDATE charging_sessions SET state='interrupted', ended_at=$2 WHERE id=$1`, [s.id, e.at]);
        await audit(q, actor(source), { tenantId: s.tenant_id as string, action: 'charging.session.energy_unknown', category: 'charger', targetType: 'session', targetId: s.id as string, detail: { csmsTx: t.csms_tx_id, reason: `ended ${why}` } });
        return null;
      }
      if (stop == null || below) return null;
      if (canTransition(s.state as SessionState, 'finishing')) {
        await q.query(`UPDATE charging_sessions SET state='finishing', meter_stop_wh=$2, ended_at=$3, last_meter_wh=$2 WHERE id=$1`, [s.id, stop, e.at]);
        if (s.state === 'interrupted') {
          await q.query(`UPDATE csms_transactions SET reconciliation='recovered', reconciliation_note='session completed from CSMS meter values after the charger reconnected' WHERE id=$1`, [t.id]);
          await audit(q, actor(source), { tenantId: s.tenant_id as string, action: 'charging.session.recovered_offline', category: 'charger', targetType: 'session', targetId: s.id as string, detail: { csmsTx: t.csms_tx_id, meterStopWh: stop } });
        }
      }
      return s.id as string;
    });
  }

  /** Finalise a session the CSMS has ended, then compare energy totals. */
  async function settle(sessionId: string, source: string) {
    const s = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM charging_sessions WHERE id=$1', [sessionId]))).rows[0];
    if (!s) return;
    if (s.state === 'finishing') await svc.finalise(s, actor(source));
    await reconcileEnergy(sessionId);
  }

  async function reconcileEnergy(sessionId: string) {
    await deps.db.sys(async (q) => {
      const s = (await q.query<Row>('SELECT meter_start_wh, meter_stop_wh, state FROM charging_sessions WHERE id=$1', [sessionId])).rows[0];
      const t = (await q.query<Row>(`SELECT id, meter_start_wh, meter_stop_wh, reconciliation FROM csms_transactions WHERE session_id=$1 AND state='ended'`, [sessionId])).rows[0];
      if (!s || !t || s.state !== 'completed' || t.meter_start_wh == null || t.meter_stop_wh == null) return;
      if (sessionWh(s.meter_start_wh, s.meter_stop_wh) == null) return;
      const csms = num(t.meter_stop_wh) - num(t.meter_start_wh), tropos = num(s.meter_stop_wh) - num(s.meter_start_wh);
      if (Math.abs(csms - tropos) > ENERGY_TOLERANCE(csms)) {
        await q.query(`UPDATE csms_transactions SET reconciliation='energy_mismatch', reconciliation_note=$2 WHERE id=$1`, [t.id, `Tropos billed ${tropos} Wh; CSMS reports ${csms} Wh`]);
      }
    });
  }

  return { ingest, flagStale: (h?: number) => flagStaleCsmsTransactions(deps, h), reconcileEnergy };
}
export type CsmsIngest = ReturnType<typeof createCsmsIngest>;

/** Scheduled: open CSMS transactions silent for too long are flagged for review (charger offline / lost frames). */
export async function flagStaleCsmsTransactions(deps: Deps, maxSilentHours = 6): Promise<number> {
  const cut = new Date(deps.now().getTime() - maxSilentHours * 3_600_000).toISOString();
  return deps.db.sys(async (q) => {
    const rows = (await q.query<Row>(`UPDATE csms_transactions SET reconciliation='stale', reconciliation_note='no frames for ${maxSilentHours} h while open'
      WHERE state='open' AND reconciliation IN ('pending','matched','unmatched') AND last_event_at < $1 RETURNING id, session_id`, [cut])).rows;
    // C.5.6: a station that went silent without the CSMS reporting a closed connection leaves its session "charging"
    // with no data. The linked session is interrupted (as for a closed connection) and completes from CSMS meter
    // values if the transaction's end arrives later.
    const ids = rows.map((r) => r.session_id).filter(Boolean);
    if (ids.length) {
      const hit = (await q.query<Row>(`UPDATE charging_sessions SET state='interrupted' WHERE id = ANY($1) AND state IN ('charging','suspended') RETURNING id, tenant_id`, [ids])).rows;
      for (const s of hit) await audit(q, systemActor('csms-stale'), { tenantId: s.tenant_id as string, action: 'charging.session.interrupted', category: 'charger', targetType: 'session', targetId: s.id as string, detail: { reason: `no frames for ${maxSilentHours} h` } });
    }
    return rows.length;
  });
}


/**
 * Scheduled: a command dispatched to a CSMS that has had no station acknowledgement within the window is marked
 * "timeout". It is NEVER re-sent automatically — an operator decides (a reset or unlock repeated blindly could act
 * twice on hardware). Commands stay "submitted" until then; the UI never shows them as executed.
 */
export async function timeOutCommands(deps: Deps, windowMinutes = 5): Promise<number> {
  const cut = new Date(deps.now().getTime() - windowMinutes * 60_000).toISOString();
  return deps.db.sys(async (q) => {
    const rows = (await q.query<Row>(`UPDATE charger_commands SET state='timeout', detail=coalesce(detail || ' · ', '') || $2, updated_at=$3
      WHERE state='submitted' AND created_at < $1 RETURNING id, tenant_id, charger_id, command`, [cut, `no station acknowledgement within ${windowMinutes} min — not retried automatically`, deps.now().toISOString()])).rows;
    for (const r of rows) await audit(q, systemActor('command-timeout'), { tenantId: r.tenant_id as string, action: `charger.command.${r.command}.timeout`, category: 'charger', targetType: 'charger', targetId: r.charger_id as string, detail: { command: r.id } });
    return rows.length;
  });
}
