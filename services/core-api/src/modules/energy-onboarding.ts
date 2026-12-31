// Phase 6 WS4: onboarding checklist for a solar asset owner. Every item is derived from records that already exist
// (nothing is self-declared), so the list cannot say "done" for something Tropos has not seen. Read-only; RLS-scoped.
import type { Hono } from 'hono';
import type { Deps, Env } from './common';
import { num, requireAuth } from './common';
import { DEFAULT_TIMEZONE } from '@tropos/shared';
import { ctxFor, hasPerm, siteAllowed } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';

type Row = Record<string, unknown>;
export type OnboardingStatus = 'done' | 'todo' | 'not_applicable';
export interface OnboardingItem { key: string; step: number; label: string; status: OnboardingStatus; detail: string; action: string | null }

/** Placeholder serials (synthetic demo or not-yet-installed equipment) never count as registered equipment. */
const PLACEHOLDER = /^(SIM-|PLAN|PLANNED-)/;
const FRESH_H = 2.25;
const some = (n: number, word: string) => `${n.toLocaleString('en-GB')} ${word}${n === 1 ? '' : 's'}`;
const day = (d: unknown) => new Date(d instanceof Date ? d : String(d).slice(0, 10)).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
const docWords = (kind: string) => (kind === 'sld' ? 'single-line diagram' : kind.replace(/_/g, ' '));
const siteTime = (at: Date, timeZone: string) => at.toLocaleString('en-GB', { timeZone, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export function registerEnergyOnboarding(app: Hono<Env>, deps: Deps) {
  app.get('/v1/energy/sites/:id/onboarding', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'energy.read')) throw new ApiError('forbidden', 'energy.read required');
    const id = c.req.param('id');
    const r = await deps.db.tx(ctxFor(p, 'energy.read'), async (q) => {
      const s = (await q.query<Row>('SELECT * FROM energy_sites WHERE id=$1', [id])).rows[0];
      if (!s || !siteAllowed(p, 'energy.read', s.tenant_id as string, s.id as string)) return null;
      return {
        s,
        devices: (await q.query<Row>('SELECT kind, serial, warranty_until, adapter, status FROM energy_devices WHERE energy_site_id=$1', [id])).rows,
        conns: (await q.query<Row>('SELECT enabled, poll_state, last_success_at FROM integration_connections WHERE energy_site_id=$1', [id])).rows,
        data: (await q.query<Row>(`SELECT count(*) FILTER (WHERE quality <> 'missing')::int n, count(*) FILTER (WHERE provider='csv_import')::int csv,
            count(*) FILTER (WHERE quality='simulated')::int sim, max(interval_start) FILTER (WHERE quality <> 'missing') latest FROM energy_intervals WHERE energy_site_id=$1`, [id])).rows[0]!,
        docs: (await q.query<Row>(`SELECT kind, count(*)::int n FROM documents WHERE owner_type='energy_site' AND owner_id=$1 AND deleted_at IS NULL GROUP BY 1`, [id])).rows,
        plans: (await q.query<Row>('SELECT count(*)::int n FROM maintenance_plans WHERE energy_site_id=$1 AND active', [id])).rows[0]!,
      };
    });
    if (!r) throw notFound('energy site');
    // The app role cannot read memberships (RLS design): a COUNT only, for the site the caller was just allowed to read.
    const owners = (await deps.db.sys((q) => q.query<Row>(`SELECT count(*)::int n FROM memberships WHERE tenant_id=$1 AND role IN ('energy_owner','site_owner')`, [r.s.tenant_id]))).rows[0]!;
    const { s } = r;
    const now = deps.now();
    const inverters = r.devices.filter((d) => d.kind === 'inverter');
    const real = r.devices.filter((d) => !PLACEHOLDER.test(String(d.serial)));
    const planned = !s.commissioned_on || new Date(s.commissioned_on as string) > now;
    const synthetic = s.record_kind === 'synthetic';
    const latest = r.data.latest ? new Date(r.data.latest as string) : null;
    const ageH = latest ? (now.getTime() - latest.getTime()) / 3_600_000 : null;
    const liveConn = r.conns.some((x) => x.enabled);
    const docKinds = new Set(r.docs.map((d) => String(d.kind)));
    const items: Omit<OnboardingItem, 'step'>[] = [
      { key: 'owner_account', label: 'Owner organisation and user', status: num(owners.n) > 0 ? 'done' : 'todo',
        detail: `${some(num(owners.n), 'owner')} in the organisation`, action: num(owners.n) > 0 ? null : 'Invite the asset owner (Operations → Organisations → Invite, role Energy owner)' },
      { key: 'site_details', label: 'Site details and location', status: s.location_precision === 'surveyed' ? 'done' : 'todo',
        detail: `${s.parish}, ${num(s.dc_kwp)} kWp DC; location ${s.location_precision === 'surveyed' ? 'surveyed' : 'approximate'}`, action: s.location_precision === 'surveyed' ? null : 'Replace the approximate coordinates with surveyed ones' },
      { key: 'capacity', label: 'AC and DC capacity', status: s.ac_kw != null ? 'done' : 'todo',
        detail: s.ac_kw != null ? `${num(s.ac_kw)} kW AC · ${num(s.dc_kwp)} kWp DC (DC/AC ${(num(s.dc_kwp) / num(s.ac_kw)).toFixed(2)})` : `${num(s.dc_kwp)} kWp DC; AC capacity not recorded`, action: s.ac_kw != null ? null : 'Record the inverter-limited AC capacity' },
      { key: 'equipment', label: 'Inverters and meters registered with real serial numbers', status: inverters.length && inverters.every((d) => !PLACEHOLDER.test(String(d.serial))) ? 'done' : 'todo',
        detail: `${some(inverters.length, 'inverter')}, ${some(r.devices.filter((d) => d.kind === 'meter').length, 'meter')}; ${some(r.devices.length - real.length, 'device')} of all without the real serial number`,
        action: inverters.length ? (real.length === r.devices.length ? null : 'Enter the as-built serial numbers from commissioning') : 'Register the inverters' },
      { key: 'warranty', label: 'Warranty records for inverters', status: inverters.length && inverters.every((d) => d.warranty_until) ? 'done' : 'todo',
        detail: `${inverters.filter((d) => d.warranty_until).length} of ${some(inverters.length, 'inverter')} with a warranty end date`, action: inverters.every((d) => d.warranty_until) && inverters.length ? null : 'Record each inverter warranty end date and upload the warranty certificate' },
      { key: 'documents', label: 'Commissioning documents (warranty, single-line diagram, datasheets)', status: docKinds.has('warranty') || docKinds.has('sld') ? 'done' : 'todo',
        detail: docKinds.size ? `on file: ${[...docKinds].map(docWords).join(', ')}` : 'no documents uploaded', action: docKinds.size ? null : 'Upload the single-line diagram and warranty certificates' },
      { key: 'commissioning', label: 'Commissioning date', status: planned ? 'todo' : 'done',
        detail: planned ? 'not commissioned: the site is shown as planned, with no performance figures' : `commissioned ${day(s.commissioned_on)}`, action: planned ? 'Complete the commissioning checklist and have it accepted, or, for a facility commissioned before Tropos, record an attested legacy date (Setup & commissioning tab)' : null },
      { key: 'data_source', label: 'Data source (vendor connection or CSV import)', status: planned ? 'not_applicable' : liveConn || num(r.data.csv) > 0 ? 'done' : 'todo',
        detail: liveConn ? 'vendor connection enabled' : num(r.data.csv) > 0 ? `${some(num(r.data.csv), 'reading')} imported by CSV` : synthetic ? 'synthetic demonstration data only' : 'no connection and no import',
        action: planned || liveConn || num(r.data.csv) > 0 ? null : 'Import historical data by CSV, or register a read-only vendor connection' },
      { key: 'first_data', label: 'First data received', status: planned ? 'not_applicable' : num(r.data.n) > 0 ? 'done' : 'todo',
        detail: num(r.data.n) > 0 ? `${some(num(r.data.n), 'reading')}${num(r.data.sim) ? `, of which ${num(r.data.sim).toLocaleString('en-GB')} synthetic` : ''}` : 'none', action: null },
      { key: 'freshness', label: 'Data is current', status: planned || !liveConn ? 'not_applicable' : ageH != null && ageH <= FRESH_H ? 'done' : 'todo',
        detail: `${planned || liveConn ? '' : 'asked only of a live connection; '}${latest ? `latest interval ${siteTime(latest, String(s.timezone ?? DEFAULT_TIMEZONE))}, site time (${ageH!.toFixed(1)} h ago)` : 'no data'}`, action: liveConn && (ageH == null || ageH > FRESH_H) ? 'Check the connection health in Data sources' : null },
      { key: 'tariffs', label: 'Utility tariffs confirmed (for savings estimates)', status: s.tariffs_confirmed ? 'done' : 'todo',
        detail: s.tariffs_confirmed ? 'confirmed' : 'placeholder tariffs: savings are labelled estimates', action: s.tariffs_confirmed ? null : 'Confirm the import tariff and export credit from a recent bill' },
      { key: 'maintenance', label: 'Maintenance plan', status: num(r.plans.n) > 0 ? 'done' : 'todo',
        detail: num(r.plans.n) > 0 ? some(num(r.plans.n), 'active plan') : 'no active plan', action: num(r.plans.n) > 0 ? null : 'Create a preventive maintenance plan' },
    ];
    const numbered: OnboardingItem[] = items.map((x, i) => ({ ...x, step: i + 1 }));
    const applicable = numbered.filter((x) => x.status !== 'not_applicable');
    return c.json({
      siteId: s.id, recordKind: s.record_kind, lifecycle: planned ? 'planned' : 'operating',
      progress: { done: applicable.filter((x) => x.status === 'done').length, applicable: applicable.length },
      items: numbered,
      note: synthetic ? 'Synthetic demonstration asset: its data is fictional and never enters an official report.' : null,
    });
  });
}
