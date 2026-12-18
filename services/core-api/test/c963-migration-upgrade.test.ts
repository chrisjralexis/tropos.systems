// C.9.6.3: upgrading a POPULATED C.9.6.1 database (migrations to 0063) through 0064 and 0065. Historical records that
// predate controlled reports must survive unchanged: an accepted commissioning record with its evidence, a confirmed
// legacy attestation, a period acknowledgement made before revisions existed, a report schedule that stored a document,
// and work orders. After the upgrade the new rules apply to new writes only (historical rows are not re-judged), the
// evidence is retained, and a controlled report can be prepared for the upgraded facility.
import { afterAll, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb, type Db } from '../src/db/db';
import { migrate, MIGRATIONS_DIR } from '../src/db/migrate';

const dbs: Db[] = [];
afterAll(async () => { for (const d of dbs) await d.close(); });
function migrationsUpTo(last: string) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tropos-mig-'));
  for (const f of readdirSync(MIGRATIONS_DIR)) if (/^\d{4}_.+\.sql$/.test(f) && f <= last) cpSync(path.join(MIGRATIONS_DIR, f), path.join(dir, f));
  return dir;
}
const ITEMS = ['documentation', 'visual_inspection', 'earthing_bonding', 'polarity', 'string_voc', 'string_current', 'insulation_resistance', 'inverter_function', 'battery_safety', 'labelling', 'monitoring', 'handover'];

async function populatedAt0063() {
  const db = await openDb({ DATABASE_URL: undefined, PGLITE_DIR: undefined } as never);
  dbs.push(db);
  await migrate(db, migrationsUpTo('0063_storage_reconcile_ledger.sql'));
  await db.sys(async (q) => {
    await q.query(`INSERT INTO tenants (id, slug, name, kind, plan_id) VALUES ('ten_c963', 'c963', 'C963 historical owner', 'energy_client', 'energy_per_site')`);
    for (const [id, email] of [['usr_c963_prep', 'prep.c963@example.invalid'], ['usr_c963_acc', 'acc.c963@example.invalid'], ['usr_c963_cust', 'cust.c963@example.invalid']]) {
      await q.query(`INSERT INTO users (id, email, display_name) VALUES ($1, $2, $1)`, [id, email]);
    }
    await q.query(`INSERT INTO memberships (user_id, tenant_id, role) VALUES ('usr_c963_prep','ten_c963','energy_manager'), ('usr_c963_acc','ten_c963','energy_owner'), ('usr_c963_cust','ten_c963','energy_owner')`);
    await q.query(`INSERT INTO portfolios (id, tenant_id, name) VALUES ('pf_c963', 'ten_c963', 'C963')`);
    for (const id of ['esite_c963_rec', 'esite_c963_leg']) {
      await q.query(`INSERT INTO energy_sites (id, tenant_id, portfolio_id, name, segment, parish, lat, lng, dc_kwp, ref_yield_kwh_per_kwp_day, record_kind) VALUES ($1, 'ten_c963', 'pf_c963', $1, 'commercial', 'St. George', 12.05, -61.75, 20, 4.4, 'synthetic')`, [id]);
    }
    await q.query(`INSERT INTO documents (id, tenant_id, owner_type, owner_id, kind, storage_ref, sha256, filename, state, scan_status) VALUES
      ('doc_c963_ev', 'ten_c963', 'energy_site', 'esite_c963_rec', 'inspection_report', 'local://ten_c963/doc_c963_ev', $1, 'ev.pdf', 'stored', 'clean'),
      ('doc_c963_report', 'ten_c963', 'energy_site', 'esite_c963_rec', 'client_report', 'local://ten_c963/doc_c963_report', $1, 'old-report.html', 'stored', 'clean')`, ['a'.repeat(64)]);
    const checklist = JSON.stringify(ITEMS.map((key) => ({ key, result: key === 'battery_safety' ? 'not_applicable' : 'pass', ...(key === 'handover' ? { evidenceDocumentId: 'doc_c963_ev' } : {}) })));
    await q.query(`INSERT INTO energy_commissioning_records (id, tenant_id, energy_site_id, status, checklist, standard_reference, prepared_by, prepared_at) VALUES ('ecr_c963', 'ten_c963', 'esite_c963_rec', 'draft', $1, 'Structured on IEC 62446-1 categories', 'usr_c963_prep', now() - interval '40 days')`, [checklist]);
    await q.query(`UPDATE energy_commissioning_records SET status='submitted', submitted_at=now() - interval '39 days' WHERE id='ecr_c963'`);
    await q.query(`UPDATE energy_commissioning_records SET status='accepted', decided_by='usr_c963_acc', decided_at=now() - interval '38 days', operational_acceptance_date=(now() - interval '38 days')::date WHERE id='ecr_c963'`);
    await q.query(`INSERT INTO energy_legacy_commissioning (id, tenant_id, energy_site_id, in_service_on, statement, attested_by, attested_at) VALUES ('elc_c963', 'ten_c963', 'esite_c963_leg', '2019-04-30', 'Historic facility; installer records on file.', 'usr_c963_prep', now())`);
    await q.query(`UPDATE energy_legacy_commissioning SET status='confirmed', confirmed_by='usr_c963_acc', confirmed_at=now() WHERE id='elc_c963'`);
    await q.query(`INSERT INTO report_acknowledgements (id, tenant_id, energy_site_id, kind, period_from, period_to, status, report_sha256, acknowledged_by, acknowledged_at) VALUES ('rack_c963_old', 'ten_c963', 'esite_c963_rec', 'performance', '2026-09-01', '2026-10-01', 'accepted', $1, 'usr_c963_cust', now() - interval '30 days')`, ['b'.repeat(64)]);
    await q.query(`INSERT INTO report_schedules (id, tenant_id, energy_site_id, cadence, next_run_on, created_by, last_document_id) VALUES ('rsc_c963', 'ten_c963', 'esite_c963_rec', 'monthly', '2026-12-01', 'usr_c963_prep', 'doc_c963_report')`);
    await q.query(`INSERT INTO work_orders (id, tenant_id, energy_site_id, kind, title, state, due_on, created_by) VALUES ('wo_c963_old', 'ten_c963', 'esite_c963_rec', 'corrective', 'Historical job', 'open', '2026-10-15', 'usr_c963_prep')`);
  });
  return db;
}

describe('C.9.6.3 · populated upgrade from the C.9.6.1 schema (0063) through 0064 and 0065', () => {
  it('upgrades without changing any historical record', async () => {
    const db = await populatedAt0063();
    const snap = async () => db.sys(async (q) => ({
      rec: (await q.query(`SELECT status, checklist, decided_by, operational_acceptance_date::text AS d FROM energy_commissioning_records WHERE id='ecr_c963'`)).rows[0],
      leg: (await q.query(`SELECT status, confirmed_by, in_service_on::text AS d FROM energy_legacy_commissioning WHERE id='elc_c963'`)).rows[0],
      ack: (await q.query(`SELECT status, report_sha256, period_from::text AS f FROM report_acknowledgements WHERE id='rack_c963_old'`)).rows[0],
      sch: (await q.query(`SELECT cadence, created_by, last_document_id, next_run_on::text AS n FROM report_schedules WHERE id='rsc_c963'`)).rows[0],
      wo: (await q.query(`SELECT state, due_on::text AS d FROM work_orders WHERE id='wo_c963_old'`)).rows[0],
      sites: (await q.query(`SELECT id, commissioned_on::text AS c, commissioning_basis AS b FROM energy_sites WHERE tenant_id='ten_c963' ORDER BY id`)).rows,
    }));
    const before = await snap();
    await migrate(db);
    const after = await snap();
    expect(after).toEqual(before);
    expect((await db.sys((q) => q.query(`SELECT revision_id, variant FROM report_acknowledgements WHERE id='rack_c963_old'`))).rows[0]).toEqual({ revision_id: null, variant: null });
    const [v] = (await db.sys((q) => q.query<{ name: string }>(`SELECT name FROM schema_migrations ORDER BY name DESC LIMIT 1`))).rows;
    // C.9R / C.9FE: the upgrade continues through every later migration (0066 disposal authority, 0067 report notices, …) to the head.
    expect(v!.name).toBe(readdirSync(MIGRATIONS_DIR).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort().at(-1));
  });

  it('after the upgrade, evidence is retained, the old acknowledgement is permanent, and new writes follow the new rules', async () => {
    const db = await populatedAt0063();
    await migrate(db);
    await expect(db.sys((q) => q.query(`UPDATE documents SET deleted_at=now() WHERE id='doc_c963_ev'`))).rejects.toThrow(/retained/);
    await expect(db.sys((q) => q.query(`UPDATE documents SET sha256=$1 WHERE id='doc_c963_ev'`, ['c'.repeat(64)]))).rejects.toThrow(/retained/);
    // The schedule's old stored document is an ordinary document (not evidence): it can still be removed.
    await db.sys((q) => q.query(`UPDATE documents SET deleted_at=now() WHERE id='doc_c963_report'`));
    await expect(db.sys((q) => q.query(`UPDATE report_acknowledgements SET status='disputed' WHERE id='rack_c963_old'`))).rejects.toThrow(/permanent/);
    // A new period acknowledgement without a revision is refused: acknowledgements now name an issued revision.
    await expect(db.sys((q) => q.query(`INSERT INTO report_acknowledgements (id, tenant_id, energy_site_id, kind, period_from, period_to, status, report_sha256, acknowledged_by, acknowledged_at) VALUES ('rack_c963_new', 'ten_c963', 'esite_c963_rec', 'performance', '2026-10-01', '2026-11-01', 'accepted', $1, 'usr_c963_cust', now())`, ['d'.repeat(64)]))).rejects.toThrow(/specific issued revision/);
    // A controlled report can be created for the upgraded facility by a member of its organisation.
    await db.sys((q) => q.query(`INSERT INTO energy_reports (id, tenant_id, energy_site_id, kind, commissioning_record_id, reference, created_by, created_at) VALUES ('rpt_c963_up', 'ten_c963', 'esite_c963_rec', 'commissioning', 'ecr_c963', 'TRP-COMM-202612-UPGRD1', 'usr_c963_prep', now())`));
    expect((await db.sys((q) => q.query(`SELECT count(*)::int AS n FROM energy_reports WHERE tenant_id='ten_c963'`))).rows[0]).toEqual({ n: 1 });
  });
});
