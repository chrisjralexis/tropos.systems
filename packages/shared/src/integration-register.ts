// Integration verification register. One entry per external integration with its verification level, evidence
// and blocker. Levels are ordered; only `approved_for_production` may run in a production deployment.
// Keep this honest: raise a level only with the evidence named here.

export const VERIFICATION_LEVELS = [
  'planned', 'synthetic_contract_tested', 'official_spec_reviewed', 'vendor_sandbox_tested', 'real_equipment_verified', 'approved_for_production',
] as const;
export type VerificationLevel = (typeof VERIFICATION_LEVELS)[number];
export const LEVEL_LABEL: Record<VerificationLevel, string> = {
  planned: 'Planned', synthetic_contract_tested: 'Synthetic contract tested', official_spec_reviewed: 'Official specification reviewed',
  vendor_sandbox_tested: 'Vendor sandbox tested', real_equipment_verified: 'Real equipment verified', approved_for_production: 'Approved for production',
};
export const levelAtLeast = (l: VerificationLevel, min: VerificationLevel) => VERIFICATION_LEVELS.indexOf(l) >= VERIFICATION_LEVELS.indexOf(min);

export interface IntegrationEntry {
  key: string; name: string; category: 'energy' | 'charging' | 'payments' | 'telematics' | 'identity' | 'communications' | 'ai';
  method: string; level: VerificationLevel; readOnly: boolean; evidence: string; blocker: string | null; doc: string;
}

export const INTEGRATION_REGISTER: readonly IntegrationEntry[] = [
  { key: 'huawei.fusionsolar', name: 'Huawei FusionSolar (northbound API)', category: 'energy', method: 'Cloud API', level: 'synthetic_contract_tested', readOnly: true,
    evidence: 'Client tested against a synthetic server (huawei.test.ts); spec profile from public sources', blocker: 'Northbound account, API host and the SmartPVMS Northbound Interface Reference for that account', doc: 'docs/45-huawei-fusionsolar.md' },
  { key: 'huawei.smartlogger', name: 'Huawei SmartLogger3000A (Modbus TCP, local)', category: 'energy', method: 'Edge gateway (Modbus TCP)', level: 'planned', readOnly: true,
    evidence: 'Architecture only (docs/45 §1)', blocker: 'SmartLogger Modbus Interface Definitions for the installed firmware; on-site gateway approval', doc: 'docs/45-huawei-fusionsolar.md' },
  { key: 'solaredge.monitoring', name: 'SolarEdge Monitoring API', category: 'energy', method: 'Cloud API', level: 'official_spec_reviewed', readOnly: true,
    evidence: 'Implemented to the public Monitoring API documentation (Phase 3); synthetic tests', blocker: 'One site API key from a REAP client and a 2-week parallel run', doc: 'docs/22-vendor-integrations.md' },
  { key: 'victron.vrm', name: 'Victron VRM', category: 'energy', method: 'Cloud API', level: 'synthetic_contract_tested', readOnly: true,
    evidence: 'Simulated adapter through the common normaliser', blocker: 'VRM API documentation review and a token from a REAP installation', doc: 'docs/46-energy-vendor-roadmap.md' },
  { key: 'sunspec.modbus', name: 'SunSpec-compatible equipment (Modbus)', category: 'energy', method: 'Edge gateway (SunSpec Modbus)', level: 'synthetic_contract_tested', readOnly: true,
    evidence: 'Simulated adapter', blocker: 'Gateway hardware selection, SunSpec model maps for the installed devices, pilot site', doc: 'docs/46-energy-vendor-roadmap.md' },
  { key: 'fronius.solarapi', name: 'Fronius Solar API (local)', category: 'energy', method: 'Local HTTP', level: 'synthetic_contract_tested', readOnly: true,
    evidence: 'Simulated adapter', blocker: 'Local gateway pilot and documentation review for the installed firmware', doc: 'docs/46-energy-vendor-roadmap.md' },
  { key: 'deye.sunsynk', name: 'Deye / Sunsynk', category: 'energy', method: 'Cloud (unclear) or Modbus', level: 'planned', readOnly: true,
    evidence: 'Simulated adapter only', blocker: 'Confirm an official API programme exists; otherwise Modbus via the edge gateway', doc: 'docs/46-energy-vendor-roadmap.md' },
  { key: 'energy.csv_import', name: 'CSV import (manufacturer-independent)', category: 'energy', method: 'Validated file upload', level: 'approved_for_production', readOnly: true,
    evidence: 'Tropos-owned; validation, provenance and permission tests (energy-import.test.ts)', blocker: null, doc: 'docs/53-energy-data.md' },
  { key: 'citrineos', name: 'CitrineOS CSMS', category: 'charging', method: 'CSMS message API + OCPP-J frame mirror', level: 'official_spec_reviewed', readOnly: false,
    evidence: 'Built to citrineos-core source @ 4fd7599; ingestion tested with synthetic OCPP 1.6J/2.0.1 frames', blocker: 'Staging CitrineOS instance and the HIL protocol with one authorised charger', doc: 'docs/48-csms-integration.md' },
  { key: 'wipay', name: 'WiPay', category: 'payments', method: 'Hosted payment page + signed webhooks', level: 'planned', readOnly: false,
    evidence: 'Provider-neutral contract and sandbox simulator only', blocker: 'Read docs.wipayfinancial.com (blocked from the development environment) and a sandbox merchant account', doc: 'docs/21-payments.md' },
  { key: 'powertranz', name: 'PowerTranz / First Atlantic Commerce', category: 'payments', method: 'Gateway API (bank-provided)', level: 'planned', readOnly: false,
    evidence: 'None', blocker: 'Integration guide from the acquiring bank', doc: 'docs/21-payments.md' },
  { key: 'telematics', name: 'Vehicle telematics provider', category: 'telematics', method: 'OEM / aggregator API', level: 'planned', readOnly: true,
    evidence: 'Simulated OEM adapter (Phase 3 contract)', blocker: 'VIN study and provider choice', doc: 'docs/23-telematics.md' },
  { key: 'oidc', name: 'Managed identity provider (OIDC)', category: 'identity', method: 'OIDC authorization code + PKCE', level: 'synthetic_contract_tested', readOnly: true,
    evidence: 'Mock IdP in CI (staging and container smoke); C.7.2: browser sign-in and new-user invitation journeys (Transition, Operations) with authorization code + PKCE completed by the web server (tests/e2e-oidc)', blocker: "REAP's IdP tenant (DEC-C4-01)", doc: 'docs/78-staging-setup-guide.md' },
  { key: 'email', name: 'Transactional e-mail provider', category: 'communications', method: 'Provider API behind MessageProvider (outbox, encrypted links)', level: 'synthetic_contract_tested', readOnly: false,
    evidence: 'C.7.3: outbox, templates, retries, rate limits and redaction tested with the development log provider; staging and production default to off (nothing sent). C.9.0: SMTP reference adapter (MAIL_PROVIDER=smtp) tested against an in-process fake SMTP server (c9-smtp.test.ts); no message sent', blocker: 'Provider choice, sending domain and DNS (DEC-C6-01, OA-19)', doc: 'docs/77-transactional-communications.md' },
  { key: 'ai.anthropic', name: 'Anthropic Messages API (reference AI provider)', category: 'ai', method: 'Server-side SDK behind the AI gateway (budgets, reservations, audit)', level: 'synthetic_contract_tested', readOnly: true,
    evidence: 'C.9.0: the real SDK driven against a mock HTTP server (c9-ai-anthropic.test.ts); no billable call. Off unless AI_PROVIDER=anthropic, AI_EXTERNAL_APPROVED=yes and a key are all set', blocker: 'Owner approval, AI governance lead, prices and budgets, data-processing terms (OA-16, OA-17, OA-31)', doc: 'docs/83-tropos-intelligence.md' },
];
export const integration = (key: string) => INTEGRATION_REGISTER.find((x) => x.key === key);
