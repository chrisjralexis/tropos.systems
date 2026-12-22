// Tropos Edge agent (ADR-0010). One cycle: pull configuration (validated against the schema), poll each mapped piece of
// equipment read-only, queue the observations locally, send the oldest batch, send health. The cloud cannot send
// commands: the only thing the agent ever receives is its configuration and acknowledgements.
import { statfsSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { decodeRegisters, EDGE_PROTOCOL, GatewayConfig, MAX_BATCH_OBSERVATIONS, registerCount, verifyAck, verifyHealthAck, type Observation, type TelemetryAck } from '@tropos/edge-protocol';
import { readRegisters } from './modbus';
import { Queue } from './queue';
import { HttpStatusError, NetworkError, signedFetch } from './client';
import { loadOrCreateIdentity, saveEnrolment, type Identity } from './identity';

export const AGENT_VERSION = '0.1.0-alpha.1';

export async function enrol(dataDir: string, api: string, code: string): Promise<{ gatewayId: string; fingerprint: string }> {
  const id = loadOrCreateIdentity(dataDir);
  const r = await fetch(new URL('/v1/edge/enrol', api), { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, publicKey: id.publicKeyB64, agentVersion: AGENT_VERSION, hardware: process.env.TROPOS_EDGE_HARDWARE ?? `${process.platform}-${process.arch}` }) });
  const j = await r.json().catch(() => ({})) as { gatewayId?: string; fingerprint?: string; error?: { message?: string } };
  // The limit is applied before the code is looked at, so the single-use code is still valid.
  if (r.status === 429) throw new Error('Too many enrolment or sign-in attempts from this address. Wait one minute and run the same command again: the code has not been used.');
  if (!r.ok || !j.gatewayId) throw new Error(j.error?.message ?? `enrolment refused (${r.status})`);
  saveEnrolment(dataDir, j.gatewayId, api);
  return { gatewayId: j.gatewayId, fingerprint: id.fingerprint };
}

export type UploadStop = 'empty' | 'limit' | 'offline' | 'unsupported' | 'not_approved' | 'server_error' | 'refused' | 'invalid_ack';
type PollResult = { equipment: string; ok: boolean; at: string; error?: string };
/** Why Tropos Core refused a request, in one line. Its message is shown as plain text and cut short. */
function refusal(e: HttpStatusError): string {
  const said = (e.body as { error?: { message?: unknown } } | null)?.error?.message;
  const message = typeof said === 'string' ? said.replace(/[^\x20-\x7e]+/g, ' ').slice(0, 160) : '';
  if (e.status === 401 || e.status === 403) return `Tropos Core did not accept this gateway (HTTP ${e.status}): check its approval and its clock`;
  if (e.status === 429 || e.status >= 500) return `Tropos Core is busy or failing (HTTP ${e.status})`;
  return `Tropos Core refused the report (HTTP ${e.status})${message ? `: ${message}` : ''}`;
}

export class Agent {
  readonly id: Identity;
  readonly queue: Queue;
  config: GatewayConfig | null = null;
  polls: PollResult[] = [];
  constructor(private dataDir: string, opts: { queueCap?: number } = {}) {
    this.id = loadOrCreateIdentity(dataDir);
    this.queue = new Queue(path.join(dataDir, 'queue.db'), opts.queueCap);
  }
  close() { this.queue.close(); }

  /** 'error' means Tropos Core answered but not with a usable configuration: the last valid one stays in use. */
  async pullConfig(): Promise<'ok' | 'not_approved' | 'offline' | 'error'> {
    try {
      const c = GatewayConfig.parse(await signedFetch(this.id, 'GET', '/v1/edge/config'));
      this.config = c;
      this.queue.setMeta('config', JSON.stringify(c)); // keep working through an outage with the last valid configuration
      return 'ok';
    } catch (e) {
      if (!this.config) { const saved = this.queue.meta('config'); if (saved) this.config = GatewayConfig.parse(JSON.parse(saved)); }
      if (e instanceof HttpStatusError && e.status === 401) return 'not_approved';
      return e instanceof NetworkError ? 'offline' : 'error';
    }
  }

  /** Poll every mapped device once (read-only) and queue what was read; a failed poll is a reported fact, not a zero. */
  async poll(now = new Date()) {
    if (!this.config) return 0;
    const out: Observation[] = [];
    this.polls = [];
    for (const m of this.config.mappings) {
      const prof = this.config.profiles[m.profile];
      if (!prof) { this.polls.push({ equipment: m.equipment, ok: false, at: now.toISOString(), error: 'profile missing from configuration' }); continue; }
      try {
        for (const p of prof.parameters) {
          const words = await readRegisters({ host: m.host, port: m.port, unitId: m.unitId, fc: p.functionCode, address: p.register, count: registerCount(p.type) });
          const d = decodeRegisters(words, p);
          const t = new Date().toISOString();
          out.push({ equipment: m.equipment, parameter: p.name, value: d.value, unit: p.unit, observedAt: now.toISOString(), collectedAt: t, profile: m.profile, quality: d.quality, raw: { register: p.register, type: p.type, scale: p.scale, raw: d.raw } });
        }
        this.polls.push({ equipment: m.equipment, ok: true, at: now.toISOString() });
      } catch (e) {
        this.polls.push({ equipment: m.equipment, ok: false, at: now.toISOString(), error: (e instanceof Error ? e.message : String(e)).slice(0, 200) });
      }
    }
    this.queue.push(out);
    return out.length;
  }

  /**
   * Send batches until the queue is empty or something stops delivery. A batch is deleted only after an acknowledgement
   * that accounts for every observation in it. Nothing here throws for a server answer, so one bad answer can never stop
   * polling, buffering or health reporting.
   *
   * A request refused as such (400, 413, 422) is cut in half and retried, down to one observation. A single observation
   * that is still refused is set aside ON the gateway (kept, counted in health) so it cannot block what is behind it. At
   * most one is set aside per call: if everything is being refused, the cause is not the data, and the data stays queued.
   */
  async upload(maxRequests = 50): Promise<{ sent: number; acked: TelemetryAck[]; stopped: UploadStop }> {
    const acked: TelemetryAck[] = [];
    let limit = MAX_BATCH_OBSERVATIONS, setAside = 0;
    const done = (stopped: UploadStop) => ({ sent: acked.length, acked, stopped });
    for (let i = 0; i < maxRequests; i++) {
      const b = this.queue.nextBatch(limit);
      if (!b) return done('empty');
      let body: unknown;
      try {
        body = await signedFetch<unknown>(this.id, 'POST', '/v1/edge/telemetry', {
          protocol: EDGE_PROTOCOL, agent: { version: AGENT_VERSION, hardware: process.env.TROPOS_EDGE_HARDWARE }, configRevision: this.config?.configRevision ?? 0,
          batch: { id: b.id, sequence: b.sequence, createdAt: new Date().toISOString() }, observations: b.observations });
      } catch (e) {
        if (e instanceof NetworkError) return done('offline');
        if (!(e instanceof HttpStatusError)) throw e;
        // Unsupported version: keep the data buffered and wait for an operator-initiated update.
        if (e.status === 409) return done('unsupported');
        if (e.status === 401) return done('not_approved');
        if (![400, 413, 422].includes(e.status)) return done('server_error'); // busy or failing: try again next cycle
        if (b.observations.length > 1) { this.queue.release(b.id); limit = Math.floor(b.observations.length / 2); continue; }
        if (setAside) { this.queue.release(b.id); return done('refused'); }
        this.queue.setAside(b.id); setAside += 1; limit = MAX_BATCH_OBSERVATIONS;
        continue;
      }
      const v = verifyAck(body, { id: b.id, sequence: b.sequence, count: b.observations.length });
      if (!v.ok) return done('invalid_ack'); // the same batch, with the same id, is sent again next cycle
      this.queue.acknowledge(b.id);
      acked.push(v.ack);
      limit = Math.min(MAX_BATCH_OBSERVATIONS, limit * 2);
    }
    return done('limit');
  }

  /** B49: why the last health report was not accepted, for the person at the gateway. null = accepted. Nothing is lost by it:
   *  every incident stays and is sent again. */
  healthReason: string | null = null;
  private notAccepted(why: string): false { this.healthReason = why; return false; }

  async health(): Promise<boolean> {
    const loss = this.queue.unreportedLoss(), damage = this.queue.damage();
    let disk: number | null = null;
    try { const s = statfsSync(this.dataDir); disk = Number(s.bavail) * Number(s.bsize); } catch { disk = null; }
    try {
      const reportId = randomUUID();
      const r = await signedFetch<unknown>(this.id, 'POST', '/v1/edge/health', { protocol: EDGE_PROTOCOL, reportId, agent: { version: AGENT_VERSION }, configRevision: this.config?.configRevision ?? 0,
        queueDepth: this.queue.depth(), oldestUnacknowledgedAt: this.queue.oldest(), diskFreeBytes: disk, refusedObservations: this.queue.refused(),
        ...(damage ? { queueDamage: { at: damage.at, recovered: damage.recovered } } : {}),
        dataLoss: loss.map(({ ref, from, to, observations, reason }) => ({ id: ref, from, to, observations, reason })), polls: this.polls.slice(0, 500) });
      const v = verifyHealthAck(r, { gatewayId: this.id.gatewayId!, reportId, lossIds: loss.map((l) => l.ref), damageAt: damage?.at ?? null });
      // Every incident stays, and the next report sends it again with the same id.
      if (!v.ok) return this.notAccepted(v.reason === 'not a health receipt' ? 'Tropos Core answered without a receipt. It may be an older version: update Tropos Core before gateways' : `Tropos Core's receipt was not usable: ${v.reason}`);
      this.queue.incidentsReported(v.receipt.dataLoss.map((l) => l.id), v.receipt.queueDamage?.at ?? null);
      this.healthReason = null;
      return true;
    } catch (e) {
      if (e instanceof NetworkError) return this.notAccepted('Tropos Core could not be reached');
      if (e instanceof HttpStatusError) return this.notAccepted(refusal(e));
      throw e;
    }
  }

  async cycle() {
    const cfg = await this.pullConfig();
    const read = await this.poll();
    const up = cfg === 'not_approved' ? { sent: 0, acked: [], stopped: 'not_approved' as const } : await this.upload();
    const healthy = cfg === 'not_approved' ? this.notAccepted('This gateway is not approved') : await this.health();
    return { config: cfg, read, upload: up, health: healthy, ...(healthy ? {} : { healthReason: this.healthReason }), queueDepth: this.queue.depth() };
  }
}
