// C.9.2.4: every migration from 0053 on must declare its rollback compatibility in schema_compat (inserting its own row),
// so an older image is only ever put back in service against a schema that explicitly allows it.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR } from '../src/db/migrate';

const files = readdirSync(MIGRATIONS_DIR).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();

describe('schema compatibility declarations (C.9.2.4)', () => {
  it('every migration from 0053 inserts its own schema_compat row', () => {
    const missing = files.filter((f) => f >= '0053').filter((f) => {
      const sql = readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8');
      return !/INSERT INTO schema_compat/i.test(sql) || !sql.includes(`'${f}'`);
    });
    expect(missing).toEqual([]);
  });
  it('declared minimum schemas name real migrations', () => {
    const sql = readFileSync(path.join(MIGRATIONS_DIR, '0053_schema_compatibility.sql'), 'utf8');
    const names = [...sql.matchAll(/'(\d{4}_[^']+\.sql)'/g)].map((m) => m[1]);
    for (const n of names) expect(files).toContain(n);
  });
});
