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
  if (Array.isArray(v)) return v.slice(0, 50).map((x) => redact(x, depth + 1));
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

async function postJson(url: string, body: unknown) {
  try { await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(4000) }); } catch { /* best effort */ }
}

export interface ErrorReporter { capture(err: unknown, ctx?: Record<string, unknown>): void }
export interface AlertSink { alert(key: string, summary: string, detail?: Record<string, unknown>): void }

export function createErrorReporter(cfg: Pick<Config, 'ERROR_REPORT_URL' | 'TROPOS_ENV'>, log: Logger): ErrorReporter {
  return {
    capture(err, ctx = {}) {
      const e = err instanceof Error ? err : new Error(String(err));
      log.error(e.message, { ...ctx, stack: e.stack?.split('\n').slice(0, 6).join(' | ') });
      if (cfg.ERROR_REPORT_URL) void postJson(cfg.ERROR_REPORT_URL, redact({ environment: cfg.TROPOS_ENV, error: { name: e.name, message: e.message }, ...ctx }));
    },
  };
}

/** Alerts are de-duplicated per key for 15 minutes so a flapping check does not page repeatedly. */
export function createAlertSink(cfg: Pick<Config, 'ALERT_WEBHOOK_URL' | 'TROPOS_ENV'>, log: Logger, now: () => Date = () => new Date()): AlertSink & { sent: { key: string; summary: string }[] } {
  const last = new Map<string, number>();
  const sent: { key: string; summary: string }[] = [];
  return {
    sent,
    alert(key, summary, detail = {}) {
      const t = now().getTime();
      if ((last.get(key) ?? -Infinity) > t - 15 * 60_000) return;
      last.set(key, t);
      sent.push({ key, summary });
      log.warn(`ALERT ${key}: ${summary}`, detail);
      if (cfg.ALERT_WEBHOOK_URL) void postJson(cfg.ALERT_WEBHOOK_URL, redact({ environment: cfg.TROPOS_ENV, key, summary, detail, at: new Date(t).toISOString() }));
    },
  };
}
