// Structured logging, error reporting and alerting with personal-data redaction.
//
// • Every line is JSON (level, msg, time, cid, ...). Ship stdout to the host's log service.
// • Redaction runs on EVERY field before output: sensitive keys are dropped, and email
//   addresses, bearer tokens, JWTs, refresh tokens and phone-like numbers are masked inside
//   string values. Ids such as usr_… are pseudonymous and kept for traceability.
// • ErrorReporter / AlertSink are interfaces. The default implementations log, and POST a
//   redacted JSON body to ERROR_REPORT_URL / ALERT_WEBHOOK_URL when configured (e.g. a Sentry
//   relay, Slack/Teams webhook or the host's alerting). Nothing is sent when unset.
import type { Config } from '../config';

export type Level = 'debug' | 'info' | 'warn' | 'error';
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const SENSITIVE_KEYS = /^(authorization|cookie|password|secret|token|access_?token|refresh_?token|id_?token|api_?key|client_?secret|signature|x-tropos-signature|credential|email|phone|display_?name|name|address|lat|lng|vin|plate|card|pan|cvv|iban|payload)$/i;

const PATTERNS: [RegExp, string][] = [
  [/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, '[jwt]'],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [redacted]'],
  [/\brt_[A-Za-z0-9_-]{16,}/g, '[refresh-token]'],
  [/(\/v1\/csms\/[^/\s]+\/(?:frames|callback)\/)[^/?\s"']+/g, '$1[token]'],
  // Credentials passed as URL query parameters (some vendor APIs, e.g. SolarEdge api_key).
  [/([?&](?:api_?key|apikey|key|token|access_token|client_secret|signature|sig|password)=)[^&#\s"']+/gi, '$1[redacted]'],
  [/\bt=\d{9,},v1=[0-9a-f]{64}\b/g, '[webhook-signature]'],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]'],
  [/(?<![\w-])\+?\d[\d\s().-]{8,}\d(?![\w-])/g, '[number]'],
];

export function redactString(s: string): string {
  let out = s;
  for (const [re, rep] of PATTERNS) out = out.replace(re, rep);
  return out.length > 2000 ? out.slice(0, 2000) + '…' : out;
}

export function redact(v: unknown, depth = 0): unknown {
  if (v == null || typeof v === 'number' || typeof v === 'boolean') return v;
  if (typeof v === 'string') return redactString(v);
  if (depth > 5) return '[depth]';
  if (Array.isArray(v)) return [...v.slice(0, 50).map((x) => redact(x, depth + 1)), ...(v.length > 50 ? [`… and ${v.length - 50} more`] : [])];
  if (v instanceof Error) return { name: v.name, message: redactString(v.message) };
  if (typeof v === 'object') {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) o[k] = SENSITIVE_KEYS.test(k) ? '[redacted]' : redact(x, depth + 1);
    return o;
  }
  return String(v);
}

export interface Logger {
  debug(msg: string, f?: Record<string, unknown>): void;
  info(msg: string, f?: Record<string, unknown>): void;
  warn(msg: string, f?: Record<string, unknown>): void;
  error(msg: string, f?: Record<string, unknown>): void;
}

export function createLogger(level: Level = 'info', sink: (line: string) => void = (l) => process.stdout.write(l + '\n')): Logger {
  const emit = (lv: Level, msg: string, f: Record<string, unknown> = {}) => {
    if (ORDER[lv] < ORDER[level]) return;
    sink(JSON.stringify({ level: lv, time: new Date().toISOString(), msg: redactString(msg), ...(redact(f) as object) }));
  };
  return { debug: (m, f) => emit('debug', m, f), info: (m, f) => emit('info', m, f), warn: (m, f) => emit('warn', m, f), error: (m, f) => emit('error', m, f) };
}

/** null when it arrived, otherwise why not. The reason never contains the address: a webhook address is itself a secret. */
async function postJson(url: string, body: unknown, f: typeof fetch = fetch): Promise<string | null> {
  try {
    const r = await f(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(4000) });
    return r.ok ? null : `HTTP ${r.status}`;
  } catch (e) { const x = e as Error & { cause?: { code?: string } }; return x.cause?.code ?? x.name; }
}
/** Worth another try: no answer, too busy, or a fault on the other side. A wrong address (404) or key (403) is not. */
const mayRecover = (reason: string) => !/^HTTP 4/.test(reason) || /^HTTP (408|429)$/.test(reason);

export interface ErrorReporter { capture(err: unknown, ctx?: Record<string, unknown>): void }
export interface AlertSink {
  alert(key: string, summary: string, detail?: Record<string, unknown>): void;
  /** Resolves when every alert raised so far has arrived or was given up: before a program ends, and in tests. Says what was lost. */
  settled?(): Promise<{ key: string; reason: string }[]>;
}

export function createErrorReporter(cfg: Pick<Config, 'ERROR_REPORT_URL' | 'TROPOS_ENV'>, log: Logger): ErrorReporter {
  return {
    capture(err, ctx = {}) {
      const e = err instanceof Error ? err : new Error(String(err));
      log.error(e.message, { ...ctx, stack: e.stack?.split('\n').slice(0, 6).join(' | ') });
      if (cfg.ERROR_REPORT_URL) void postJson(cfg.ERROR_REPORT_URL, redact({ environment: cfg.TROPOS_ENV, error: { name: e.name, message: e.message }, ...ctx }))
        .then((lost) => { if (lost) log.warn('an error report did not arrive', { reason: lost }); });
    },
  };
}

/**
 * Alerts are de-duplicated per key for 15 minutes so a flapping check does not page repeatedly. C.10.8: an alert that did not
 * arrive is tried again twice, then written to the log as an error with the reason, and its key is free again, so that the next
 * occurrence is not held back. Before, a refused or unreachable address was ignored without a word.
 */
export function createAlertSink(cfg: Pick<Config, 'ALERT_WEBHOOK_URL' | 'TROPOS_ENV'>, log: Logger, now: () => Date = () => new Date(),
  o: { fetch?: typeof fetch; retryAfterMs?: number[] } = {}): AlertSink & { sent: { key: string; summary: string }[]; settled(): Promise<{ key: string; reason: string }[]> } {
  const last = new Map<string, number>();
  const sent: { key: string; summary: string }[] = [];
  const underway = new Set<Promise<void>>();
  const lost: { key: string; reason: string }[] = [];
  const deliver = async (key: string, body: unknown) => {
    const waits = [0, ...(o.retryAfterMs ?? [2_000, 10_000])];
    for (const [i, wait] of waits.entries()) {
      if (wait) await new Promise((r) => setTimeout(r, wait));
      const reason = await postJson(cfg.ALERT_WEBHOOK_URL!, body, o.fetch);
      if (!reason) return;
      if (i === waits.length - 1 || !mayRecover(reason)) {
        lost.push({ key, reason }); last.delete(key);
        log.error(`ALERT NOT DELIVERED ${key}`, { reason });
        return;
      }
    }
  };
  return {
    sent,
    async settled() { while (underway.size) await Promise.all(underway); return lost.splice(0); },
    alert(key, summary, detail = {}) {
      const t = now().getTime();
      if ((last.get(key) ?? -Infinity) > t - 15 * 60_000) return;
      last.set(key, t);
      sent.push({ key, summary });
      log.warn(`ALERT ${key}: ${summary}`, detail);
      if (!cfg.ALERT_WEBHOOK_URL) return;
      const p: Promise<void> = deliver(key, redact({ environment: cfg.TROPOS_ENV, key, summary, detail, at: new Date(t).toISOString() })).finally(() => underway.delete(p));
      underway.add(p);
    },
  };
}
