// C.9.3.7: the environment every demonstration process receives (npm run demo).
// An ALLOW-LIST, not a deny-list: only operating-system, locale, proxy/CA and npm basics are inherited from the shell.
// Anything else the shell happens to hold — DATABASE_URL, cloud keys, SMTP settings, an Anthropic key, OIDC settings,
// connector credentials, AI_PROVIDER — is dropped, and the integration switches are forced to their synthetic values.
// So a demonstration can never reach a real database, mailbox, AI provider, charger, inverter or payment service, even
// on a machine that also holds staging credentials.
const INHERIT = [
  /^(PATH|Path|HOME|USER|USERNAME|LOGNAME|SHELL|LANG|LANGUAGE|TERM|COLORTERM|TMPDIR|TMP|TEMP|TZ|CI|NO_COLOR|FORCE_COLOR)$/,
  /^LC_[A-Z]+$/,
  /^(HTTPS?_PROXY|https?_proxy|NO_PROXY|no_proxy|NODE_EXTRA_CA_CERTS)$/,        // reaching npm/Expo through a proxy
  /^npm_[a-z_]+$/i,                                                          // npm's own run-script context
  /^(SystemRoot|SYSTEMROOT|windir|WINDIR|ComSpec|COMSPEC|PATHEXT|APPDATA|LOCALAPPDATA|ProgramData|PROGRAMDATA|USERPROFILE|HOMEDRIVE|HOMEPATH)$/, // Windows
];
/** Forced on every demo process: synthetic, local and free. */
export const DEMO_FORCED = {
  TROPOS_ENV: 'development', NODE_ENV: 'development', AUTH_MODE: 'dev', SIMULATION: 'on',
  AI_PROVIDER: 'mock',                 // the free in-process mock model (no network)
  MAIL_PROVIDER: 'log',                // messages are written to the log, never sent
  OBJECT_STORAGE: 'local', ENERGY_CONNECTORS: 'off', ALLOW_UNVERIFIED_CONNECTORS: 'off',
  CHARGING_ADAPTER: 'sim', ALLOW_UNVERIFIED_CSMS: 'off', CROSS_PRODUCT_REPORTING: 'off', ORGANISATION_EXPORT: 'synthetic',
  EXPO_NO_TELEMETRY: '1',              // the Driver web export sends no usage telemetry to Expo
};
export function demoEnv(host = process.env, extra = {}) {
  const out = {};
  for (const [k, v] of Object.entries(host)) if (v !== undefined && INHERIT.some((re) => re.test(k))) out[k] = v;
  // The one documented demo switch (docs/demo-guide.md): synthetic cross-product reporting, development profiles only.
  const opt = host.CROSS_PRODUCT_REPORTING === 'on' ? { CROSS_PRODUCT_REPORTING: 'on' } : {};
  return { ...out, ...DEMO_FORCED, ...opt, ...extra };
}
/** Names from the shell that the demo deliberately ignored (printed so nobody wonders why a setting had no effect). */
export function ignoredSettings(host = process.env) {
  return Object.keys(host).filter((k) => !INHERIT.some((re) => re.test(k)) && /^(DATABASE_URL|AI_|ANTHROPIC_|OPENAI_|MAIL_|SMTP_|S3_|AWS_|OIDC_|SESSION_SECRET|PAYMENT_|HUAWEI_|SOLAREDGE_|CITRINEOS_|CSMS_|OCM_|OPEN_CHARGE_MAP|ENERGY_CONNECTORS|CHARGING_ADAPTER|OBJECT_STORAGE|ALERT_WEBHOOK_URL|ERROR_REPORT_URL)/.test(k)).sort();
}
