// C.9.6.1 C961-01: upgrading a POPULATED database from migration 0059 to the current schema.
// 0059 let one acceptor record a legacy in-service attestation. 0060 marks those rows confirmed and flags them
// single_person_pre_0060. The upgrade must succeed, keep each historical attestation exactly (no invented reviewer or
// confirmation time) and keep the facility's commissioning date. Fresh installs are covered by every other test.
import { afterAll, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb, type Db } from '../src/db/db';
import { migrate, MIGRATIONS_DIR } from '../src/db/migrate';

const dbs: Db[] = [];
afterAll(async () => { for (const d of dbs) await d.close(); });

/** A copy of the migrations directory holding only files up to and including `last`. */
function migrationsUpTo(last: string) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tropos-mig-'));
  for (const f of readdirSync(MIGRATIONS_DIR)) if (/^\d{4}_.+\.sql$/.test(f) && f <= last) cpSync(path.join(MIGRATIONS_DIR, f), path.join(dir, f));
  return dir;
}

async function populatedAt0059() {
  const db = await openDb({ DATABASE_URL: undefined, PGLITE_DIR: undefined } as never);
  dbs.push(db);
  await migrate(db, migrationsUpTo('0059_energy_commissioning_basis.sql'));
  await db.sys(async (q) => {
    await q.query(`INSERT INTO tenants (id, slug, name, kind, plan_id) VALUES ('ten_c961', 'c961', 'C961 historical owner', 'energy_client', 'energy_per_site')`);
    await q.query(`INSERT INTO users (id, email, display_name) VALUES ('usr_c961_attester', 'attester.c961@example.invalid', 'C961 attester')`);
    await q.query(`INSERT INTO portfolios (id, tenant_id, name) VALUES ('pf_c961', 'ten_c961', 'C961')`);
    await q.query(`INSERT INTO energy_sites (id, tenant_id, portfolio_id, name, segment, parish, lat, lng, dc_kwp, ref_yield_kwh_per_kwp_day, record_kind)
      VALUES ('esite_c961_hist', 'ten_c961', 'pf_c961', 'C961 historical roof', 'commercial', 'St. George', 12.05, -61.75, 40, 4.2, 'client')`);
    // Exactly what 0059's legacy route wrote: the attestation, then the date with basis legacy_attested.
    await q.query(`INSERT INTO energy_legacy_commissioning (id, tenant_id, energy_site_id, in_service_on, statement, attested_by, attested_at)
      VALUES ('elc_c961_hist', 'ten_c961', 'esite_c961_hist', '2019-04-30', 'Installer certificate held at the owner office; commissioned before Tropos.', 'usr_c961_attester', '2026-12-09T10:00:00Z')`);
    await q.query(`UPDATE energy_sites SET commissioned_on='2019-04-30', commissioning_basis='legacy_attested' WHERE id='esite_c961_hist'`);
  });
  return db;
}

describe('C961-01 · upgrade of a populated 0059 database', () => {
  it('migrates to the current schema and preserves the single-person historical attestation exactly', async () => {
    const db = await populatedAt0059();
    const applied = await migrate(db);
    expect(applied[0]).toBe('0060_energy_commissioning_integrity.sql');
    const [l] = (await db.query<any>(`SELECT status, confirmed_by, confirmed_at, single_person_pre_0060, attested_by, attested_at::text AS attested_at, in_service_on::text AS d, evidence_level FROM energy_legacy_commissioning WHERE id='elc_c961_hist'`)).rows;
    expect(l).toMatchObject({ status: 'confirmed', confirmed_by: null, confirmed_at: null, single_person_pre_0060: true, attested_by: 'usr_c961_attester', d: '2019-04-30', evidence_level: 'incomplete' });
    const [s] = (await db.query<any>(`SELECT commissioned_on::text AS c, commissioning_basis AS b FROM energy_sites WHERE id='esite_c961_hist'`)).rows;
    expect(s).toMatchObject({ c: '2019-04-30', b: 'legacy_attested' });
  });

  it('after the upgrade the historical record stays immutable and new attestations still need a second person', async () => {
    const db = await populatedAt0059();
    await migrate(db);
    await expect(db.sys((q) => q.query(`UPDATE energy_legacy_commissioning SET statement='rewritten after the upgrade' WHERE id='elc_c961_hist'`))).rejects.toThrow(/immutable/);
    // A new row may not claim the pre-0060 exemption.
    await expect(db.sys((q) => q.query(`INSERT INTO energy_legacy_commissioning (id, tenant_id, energy_site_id, in_service_on, statement, attested_by, attested_at, status, single_person_pre_0060)
      VALUES ('elc_c961_new', 'ten_c961', 'esite_c961_hist', '2018-01-01', 'Attempt to use the historical exemption.', 'usr_c961_attester', now(), 'confirmed', true)`))).rejects.toThrow();
  });
});
