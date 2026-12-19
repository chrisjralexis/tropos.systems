// Tropos Edge agent (ADR-0010). One cycle: pull configuration (validated against the schema), poll each mapped piece of
// equipment read-only, queue the observations locally, send the oldest batch, send health. The cloud cannot send
// commands: the only thing the agent ever receives is its configuration and acknowledgements.
import { statfsSync } from 'node:fs';
import path from 'node:path';
import { decodeRegisters, EDGE_PROTOCOL, GatewayConfig, MAX_BATCH_OBSERVATIONS, registerCount, type Observation, type TelemetryAck } from '@tropos/edge-protocol';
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
  if (!r.ok || !j.gatewayId) throw new Error(j.error?.message ?? `enrolment refused (${r.status})`);
  saveEnrolment(dataDir, j.gatewayId, api);
  return { gatewayId: j.gatewayId, fingerprint: id.fingerprint };
}

type PollResult = { equipment: string; ok: boolean; at: string; error?: string };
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

  async pullConfig(): Promise<'ok' | 'not_approved' | 'offline'> {
    try {
      const c = GatewayConfig.parse(await signedFetch(this.id, 'GET', '/v1/edge/config'));
      this.config = c;
      this.queue.setMeta('config', JSON.stringify(c)); // keep working through an outage with the last valid configuration
      return 'ok';
    } catch (e) {
      if (!this.config) { const saved = this.queue.meta('config'); if (saved) this.config = GatewayConfig.parse(JSON.parse(saved)); }
      if (e instanceof HttpStatusError && e.status === 401) return 'not_approved';
      if (e instanceof NetworkError) return 'offline';
      throw e;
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

  /** Send batches until the queue is empty or the network fails. A batch is deleted only after its acknowledgement. */
  async upload(maxBatches = 50): Promise<{ sent: number; acked: TelemetryAck[]; stopped: 'empty' | 'offline' | 'unsupported' | 'not_approved' }> {
    const acked: TelemetryAck[] = [];
    for (let i = 0; i < maxBatches; i++) {
      const b = this.queue.nextBatch(MAX_BATCH_OBSERVATIONS);
      if (!b) return { sent: i, acked, stopped: 'empty' };
      try {
        const ack = await signedFetch<TelemetryAck>(this.id, 'POST', '/v1/edge/telemetry', {
          protocol: EDGE_PROTOCOL, agent: { version: AGENT_VERSION, hardware: process.env.TROPOS_EDGE_HARDWARE }, configRevision: this.config?.configRevision ?? 0,
          batch: { id: b.id, sequence: b.sequence, createdAt: new Date().toISOString() }, observations: b.observations });
        if (ack.batchId !== b.id) throw new Error('acknowledgement names another batch');
        this.queue.acknowledge(b.id);
        acked.push(ack);
      } catch (e) {
        if (e instanceof NetworkError) return { sent: i, acked, stopped: 'offline' };
        // Unsupported version: keep the data buffered and wait for an operator-initiated update.
        if (e instanceof HttpStatusError && e.status === 409) return { sent: i, acked, stopped: 'unsupported' };
        if (e instanceof HttpStatusError && e.status === 401) return { sent: i, acked, stopped: 'not_approved' };
        throw e;
      }
    }
    return { sent: maxBatches, acked, stopped: 'empty' };
  }

  async health(): Promise<boolean> {
    const loss = this.queue.unreportedLoss();
    let disk: number | null = null;
    try { const s = statfsSync(this.dataDir); disk = Number(s.bavail) * Number(s.bsize); } catch { disk = null; }
    try {
      await signedFetch(this.id, 'POST', '/v1/edge/health', { protocol: EDGE_PROTOCOL, agent: { version: AGENT_VERSION }, configRevision: this.config?.configRevision ?? 0,
        queueDepth: this.queue.depth(), oldestUnacknowledgedAt: this.queue.oldest(), diskFreeBytes: disk,
        dataLoss: loss.map(({ from, to, observations, reason }) => ({ from, to, observations, reason })), polls: this.polls.slice(0, 500) });
      this.queue.lossReported(loss.map((l) => l.id));
      return true;
    } catch (e) { if (e instanceof NetworkError || e instanceof HttpStatusError) return false; throw e; }
  }

  async cycle() {
    const cfg = await this.pullConfig();
    const read = await this.poll();
    const up = cfg === 'not_approved' ? { sent: 0, acked: [], stopped: 'not_approved' as const } : await this.upload();
    const healthy = cfg === 'not_approved' ? false : await this.health();
    return { config: cfg, read, upload: up, health: healthy, queueDepth: this.queue.depth() };
  }
}
